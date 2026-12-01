import { FULL_TEST_COMPONENT_COUNT } from '../full-test.constants';
import {
  FullTestEligibilityPolicy,
  standaloneEligibilityPolicy,
} from '../policies/full-test-eligibility.policy';
import { ApplicationError } from '../../../common/errors/application.error';
import {
  FullTestSetsRepository,
  SetRow,
} from '../repositories/full-test-sets.repository';
import { resolveSelection } from '../repositories/session-selection';
import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DataSource } from 'typeorm';
import { ListTestsQueryDto } from '../../../common/tests/list-tests-query.dto';
import { AttemptPurpose } from '../../test-attempts/types/attempt.type';
import { FullTestSnapshot, validOrder } from '../full-test.policy';
import { SaveFullTestDto } from '../dto/admin-full-tests.dto';

@Injectable()
export class AdminFullTestsService {
  constructor(
    private readonly db: DataSource,
    private readonly eligibility: FullTestEligibilityPolicy = standaloneEligibilityPolicy(),
  ) {}

  async candidates(purpose: AttemptPurpose) {
    return FullTestSetsRepository.candidates(
      this.db.manager,
      purpose,
      this.eligibility,
    );
  }

  list(query: ListTestsQueryDto) {
    return FullTestSetsRepository.list(this.db.manager, query);
  }
  previewChild(id: string, snapshotId: string) {
    return FullTestSetsRepository.previewChild(this.db.manager, id, snapshotId);
  }
  usedBy(id: string) {
    return FullTestSetsRepository.usedBy(this.db.manager, id);
  }
  get(id: string, manager = this.db.manager, lock = false): Promise<SetRow> {
    return FullTestSetsRepository.get(id, manager, lock);
  }
  private assertEditable(row: SetRow, version?: number) {
    if (row.version !== version || row.status === 'ARCHIVED')
      throw new ApplicationError(
        'FULL_TEST_SET_VERSION_CONFLICT',
        'Reload this Full Test before editing.',
        409,
      );
  }

  save(
    actor: string,
    dto: SaveFullTestDto,
    id?: string,
    connection = this.db.manager,
  ) {
    if (!dto.title.trim() || !validOrder(dto.order))
      throw new ApplicationError(
        'FULL_TEST_SET_INCOMPLETE',
        'Title and five ordered components are required',
      );
    return connection.transaction(async (manager) => {
      if (id) {
        const current = await this.get(id, manager, true);
        this.assertEditable(current, dto.version);
        if (current.status === 'PUBLISHED' && current.purpose !== dto.purpose)
          throw new ApplicationError(
            'FULL_TEST_SET_PURPOSE_IMMUTABLE',
            'The purpose of a Full Test set cannot change.',
          );
      }
      const { resolved: components, unavailable } = await resolveSelection(
        manager,
        dto.components,
        dto.purpose,
        this.eligibility,
      );
      if (unavailable.length)
        throw ApplicationError.withDetails(
          'FULL_TEST_COMPONENT_UNAVAILABLE',
          'Unavailable components',
          400,
          { components: unavailable },
        );
      const values = [
        actor,
        dto.title.trim(),
        dto.purpose,
        { pictureUrl: dto.pictureUrl },
        { order: dto.order, description: dto.description, components },
      ];
      const saved = await FullTestSetsRepository.save(manager, id, values);
      await FullTestSetsRepository.audit(
        manager,
        actor,
        id ? 'UPDATE_FULL_TEST' : 'CREATE_FULL_TEST',
        saved.id,
        saved.version,
      );
      return this.get(saved.id, manager);
    });
  }

  changeStatus(
    id: string,
    actor: string,
    version: number,
    action: 'publish' | 'archive',
    connection = this.db.manager,
  ) {
    return connection.transaction(async (manager) => {
      const row = await this.get(id, manager, true);
      this.assertEditable(row, version);
      if (action === 'archive') {
        await FullTestSetsRepository.archive(manager, id, actor);
      } else {
        const { order, components, description } = row.part_contents;
        if (
          !validOrder(order) ||
          components.length !== FULL_TEST_COMPONENT_COUNT
        )
          throw new ApplicationError(
            'FULL_TEST_SET_INCOMPLETE',
            'Complete all five components before publishing',
          );
        const { resolved: pinned, unavailable } = await resolveSelection(
          manager,
          components,
          row.purpose,
          this.eligibility,
        );
        if (unavailable.length)
          throw ApplicationError.withDetails(
            'FULL_TEST_COMPONENT_UNAVAILABLE',
            'Unavailable components',
            400,
            { components: unavailable },
          );
        const snapshot: FullTestSnapshot = {
          kind: 'FULL_TEST',
          details: { title: row.title, description, cover: row.cover },
          order,
          components: order.map((skill) =>
            pinned.find((p) => p.component === skill)!,
          ),
        };
        const hash = createHash('sha256')
          .update(JSON.stringify(snapshot))
          .digest('hex');
        await FullTestSetsRepository.publish(
          manager,
          id,
          actor,
          row.version + 1,
          snapshot,
          hash,
        );
      }
      await FullTestSetsRepository.audit(
        manager,
        actor,
        action === 'publish' ? 'PUBLISH_FULL_TEST' : 'ARCHIVE_FULL_TEST',
        id,
        row.version + 1,
      );
      return this.get(id, manager);
    });
  }
}
