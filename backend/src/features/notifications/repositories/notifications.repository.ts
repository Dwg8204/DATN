import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { CreateNotificationDto } from '../dto/create-notification.dto';
import { QueryAdminNotificationDto } from '../dto/query-admin-notification.dto';
import { QueryUserNotificationDto } from '../dto/query-user-notification.dto';

export type NotificationRow = {
  id: string;
  created_by: string | null;
  title: string;
  content: string;
  type: string;
  channel: string;
  audience_type: string;
  audience_role_id: string | null;
  attachment: Record<string, unknown> | null;
  action_path: string | null;
  scheduled_at: Date | null;
  status: string;
  sent_at: Date | null;
  created_at: Date;
  updated_at: Date;
  recipient_count?: number;
  recipient_emails?: string[];
  dedupe_key?: string | null;
};

export type UserNotificationInboxRow = {
  recipient_id: string;
  notification_id: string;
  title: string;
  content: string;
  type: string;
  channel: string;
  action_path: string | null;
  attachment: Record<string, unknown> | null;
  delivered_at: Date | null;
  read_at: Date | null;
  created_at: Date;
};

export type NotificationDeliveryRow = UserNotificationInboxRow & { user_id: string };

export type ScheduledNotificationRecipientRow = {
  recipient_id: string;
  user_id: string;
  email: string | null;
  is_active: boolean;
};

@Injectable()
export class NotificationsRepository {
  static createForUser(manager:EntityManager, notice:{title:string;content:string;type:string;channel:string;actionPath:string;scheduledAt?:Date;dedupeKey:string;userId:string}){
   return manager.query(`WITH notice AS (
     INSERT INTO notifications(title,content,type,channel,audience_type,action_path,status,scheduled_at,dedupe_key)
     VALUES($1,$2,$3,$4,'SELECTED_USERS',$5,'SCHEDULED',coalesce($6,now()),$7)
     ON CONFLICT(dedupe_key) DO NOTHING RETURNING id)
     INSERT INTO notification_recipients(notification_id,user_id,delivery_status)
     SELECT id,$8,'PENDING' FROM notice ON CONFLICT(notification_id,user_id) DO NOTHING`,
     [notice.title,notice.content,notice.type,notice.channel,notice.actionPath,notice.scheduledAt??null,notice.dedupeKey,notice.userId]);
  }
  constructor(private readonly dataSource: DataSource) {}

  // --- ADMIN METHODS ---

  async findActiveUserEmails(userIds: string[]): Promise<string[]> {
    if (userIds.length === 0) return [];
    const rows = await this.dataSource.query<Array<{ email: string }>>(
      `SELECT email FROM users
       WHERE id = ANY($1::uuid[]) AND status = 'ACTIVE' AND deleted_at IS NULL
         AND email IS NOT NULL AND btrim(email) <> ''`,
      [userIds],
    );
    return rows.map(row => row.email);
  }

  async findActiveUserIds(userIds: string[]): Promise<string[]> {
    if (userIds.length === 0) return [];
    const rows = await this.dataSource.query<Array<{ id: string }>>(
      `SELECT id FROM users
       WHERE id = ANY($1::uuid[]) AND status = 'ACTIVE' AND deleted_at IS NULL`,
      [userIds],
    );
    return rows.map(row => row.id);
  }

  async createNotification(creatorId: string, dto: CreateNotificationDto): Promise<NotificationRow> {
    return this.dataSource.transaction(async manager => {
      const isScheduled = Boolean(dto.scheduledAt);
      const rows = await manager.query<NotificationRow[]>(
        `INSERT INTO notifications (
          created_by, title, content, type, channel, audience_type, audience_role_id, attachment,
          action_path, scheduled_at, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11)
        RETURNING id, created_by, title, content, type, channel, audience_type, audience_role_id,
                  attachment, action_path, scheduled_at, status, sent_at, created_at, updated_at`,
        [
          creatorId,
          dto.title,
          dto.content,
          dto.type,
          dto.channel,
          dto.audienceType,
          dto.audienceRoleId ?? null,
          dto.attachment ? JSON.stringify(dto.attachment) : null,
          dto.actionPath ?? null,
          dto.scheduledAt ?? null,
          isScheduled ? 'SCHEDULED' : 'DRAFT',
        ],
      );
      const notification = rows[0];
      if (isScheduled) {
        await this.insertRecipients(manager, notification, dto.targetUserIds, 'PENDING');
      }
      return notification;
    });
  }

  async findAdminNotifications(query: QueryAdminNotificationDto): Promise<{ data: NotificationRow[]; total: number }> {
    const values: unknown[] = [];
    const where: string[] = [];

    if (query.status) {
      values.push(query.status);
      where.push(`n.status = $${values.length}`);
    }

    if (query.search?.trim()) {
      values.push(query.search.trim());
      const term = `lower($${values.length}::text)`;
      where.push(`(strpos(lower(n.title), ${term}) > 0
        OR strpos(lower(n.content), ${term}) > 0
        OR strpos(lower(COALESCE(n.attachment->>'name', '')), ${term}) > 0
        OR strpos(lower(n.status::text), ${term}) > 0
        OR strpos(CASE WHEN n.channel='EMAIL' THEN 'email' ELSE 'push notification' END, ${term}) > 0
        OR EXISTS (SELECT 1 FROM notification_recipients sr JOIN users su ON su.id=sr.user_id
          WHERE sr.notification_id=n.id AND strpos(lower(su.email::text), ${term}) > 0))`);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const offset = (query.page - 1) * query.pageSize;
    const limitParam = `$${values.length + 1}`;
    const offsetParam = `$${values.length + 2}`;

    const [rows, countRows] = await Promise.all([
      this.dataSource.query<NotificationRow[]>(
        `SELECT id, created_by, title, content, type, channel, audience_type, audience_role_id,
                attachment, action_path, scheduled_at, status, sent_at, created_at, updated_at,
                (SELECT count(*)::int FROM notification_recipients r WHERE r.notification_id = n.id) AS recipient_count,
                COALESCE((SELECT array_agg(u.email::text ORDER BY u.email)
                          FROM notification_recipients r JOIN users u ON u.id = r.user_id
                          WHERE r.notification_id = n.id), ARRAY[]::text[]) AS recipient_emails
         FROM notifications n
         ${whereSql}
         ORDER BY n.created_at DESC, n.id DESC
         LIMIT ${limitParam} OFFSET ${offsetParam}`,
        [...values, query.pageSize, offset],
      ),
      this.dataSource.query<Array<{ total: string }>>(
        `SELECT count(*)::text AS total FROM notifications n ${whereSql}`,
        values,
      ),
    ]);

    return {
      data: rows,
      total: Number(countRows[0]?.total ?? 0),
    };
  }

  async findNotificationById(id: string): Promise<NotificationRow | null> {
    const rows = await this.dataSource.query<NotificationRow[]>(
      `SELECT id, created_by, title, content, type, channel, audience_type, audience_role_id,
              attachment, action_path, scheduled_at, status, sent_at, created_at, updated_at,
              (SELECT count(*)::int FROM notification_recipients r WHERE r.notification_id = notifications.id) AS recipient_count,
              COALESCE((SELECT array_agg(u.email::text ORDER BY u.email)
                        FROM notification_recipients r JOIN users u ON u.id = r.user_id
                        WHERE r.notification_id = notifications.id), ARRAY[]::text[]) AS recipient_emails
       FROM notifications
       WHERE id = $1
       LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  }

  async dispatchNotification(notificationId: string, targetUserIds?: string[]): Promise<number> {
    return this.dataSource.transaction(async manager => {
      const notifs = await manager.query<NotificationRow[]>(
        `SELECT * FROM notifications WHERE id = $1 FOR UPDATE`,
        [notificationId],
      );
      const notif = notifs[0];
      if (!notif) return 0;

      const insertedCount = await this.insertRecipients(manager, notif, targetUserIds, 'DELIVERED');

      await manager.query(
        `UPDATE notifications SET status = 'SENT', sent_at = now(), updated_at = now() WHERE id = $1`,
        [notificationId],
      );

      return insertedCount;
    });
  }

  async claimDueNotifications(limit: number, asOf = new Date()): Promise<NotificationRow[]> {
    // Keep the outer command a SELECT: TypeORM returns [rows, affected] for
    // a raw UPDATE, which is not the NotificationRow[] consumed by the worker.
    return this.dataSource.query<NotificationRow[]>(
      `WITH due AS (
         SELECT id
         FROM notifications
         WHERE ((status = 'SCHEDULED' AND scheduled_at <= $2)
            OR (status = 'SENDING' AND updated_at < $2::timestamptz - interval '10 minutes'))
           AND NOT (type='LEARNING_REPORT' AND channel='EMAIL' AND dedupe_key LIKE 'report:%')
         ORDER BY scheduled_at ASC
         FOR UPDATE SKIP LOCKED
         LIMIT $1
       ), claimed AS (
       UPDATE notifications n
       SET status = 'SENDING', updated_at = $2
       FROM due
       WHERE n.id = due.id
       RETURNING n.id, n.created_by, n.title, n.content, n.type, n.channel, n.audience_type,
                 n.audience_role_id, n.attachment, n.action_path, n.scheduled_at, n.status,
                 n.sent_at, n.created_at, n.updated_at, n.dedupe_key
       ) SELECT * FROM claimed`,
      [limit, asOf],
    );
  }

  /** Claim complete recipient groups, not a truncated list of individual emails. */
  async claimDueReportEmailGroups(limit: number, asOf = new Date()): Promise<Array<{ userId: string; notifications: NotificationRow[] }>> {
    return this.dataSource.transaction(async manager => {
      const users = await manager.query<Array<{ id: string }>>(
        `SELECT u.id FROM users u WHERE EXISTS(
          SELECT 1 FROM notification_recipients r JOIN notifications n ON n.id=r.notification_id
          WHERE r.user_id=u.id AND r.delivery_status='PENDING' AND n.type='LEARNING_REPORT' AND n.channel='EMAIL' AND n.dedupe_key LIKE 'report:%'
            AND ((n.status='SCHEDULED' AND n.scheduled_at<=$2) OR (n.status='SENDING' AND n.updated_at<$2::timestamptz-interval '10 minutes')))
          AND NOT EXISTS(SELECT 1 FROM notification_recipients r JOIN notifications n ON n.id=r.notification_id
            WHERE r.user_id=u.id AND n.type='LEARNING_REPORT' AND n.channel='EMAIL' AND n.status='SENDING' AND n.updated_at>=$2::timestamptz-interval '10 minutes')
        ORDER BY u.id LIMIT $1 FOR UPDATE OF u SKIP LOCKED`, [limit, asOf],
      );
      const groups: Array<{ userId: string; notifications: NotificationRow[] }> = [];
      for (const user of users) {
        const notifications = await manager.query<NotificationRow[]>(
          `WITH due AS (
            SELECT n.id FROM notifications n JOIN notification_recipients r ON r.notification_id=n.id
            WHERE r.user_id=$1 AND r.delivery_status='PENDING' AND n.type='LEARNING_REPORT' AND n.channel='EMAIL' AND n.dedupe_key LIKE 'report:%'
              AND ((n.status='SCHEDULED' AND n.scheduled_at<=$2) OR (n.status='SENDING' AND n.updated_at<$2::timestamptz-interval '10 minutes'))
            FOR UPDATE OF n SKIP LOCKED
          ), claimed AS (UPDATE notifications n SET status='SENDING',updated_at=$2 FROM due WHERE n.id=due.id RETURNING n.*)
          SELECT * FROM claimed ORDER BY scheduled_at,id`, [user.id, asOf],
        );
        if (notifications.length) groups.push({ userId: user.id, notifications });
      }
      return groups;
    });
  }

  async isReportEmailEligible(userId: string, dedupeKey: string): Promise<boolean> {
    const [row] = await this.dataSource.query<Array<{ eligible: boolean }>>(
      `SELECT EXISTS(SELECT 1 FROM learning_insights i JOIN users u ON u.id=i.user_id JOIN roles r ON r.id=u.role_id
        LEFT JOIN learner_preferences p ON p.user_id=u.id
        WHERE i.user_id=$1 AND $2='report:'||i.id::text||':EMAIL'
          AND i.kind IN ('WEEKLY','MIDTERM','FINAL') AND u.status='ACTIVE' AND u.deleted_at IS NULL AND r.code='STUDENT'
          AND COALESCE(p.email_report_enabled,true)) eligible`, [userId, dedupeKey],
    );
    return row.eligible;
  }

  async recordReportDelivered(userId: string, dedupeKey: string, channel: string) {
    if (!dedupeKey.startsWith('report:')) return;
    await this.dataSource.query(
      `UPDATE learning_insights SET
        notified_at=CASE WHEN $3='IN_APP' THEN COALESCE(notified_at,now()) ELSE notified_at END,
        emailed_at=CASE WHEN $3='EMAIL' THEN COALESCE(emailed_at,now()) ELSE emailed_at END
       WHERE user_id=$1 AND $2='report:'||id::text||':'||$3`, [userId, dedupeKey, channel],
    );
  }

  async claimScheduledNotificationNow(id: string): Promise<NotificationRow | null> {
    const rows = await this.dataSource.query<NotificationRow[]>(
      `WITH claimed AS (UPDATE notifications
       SET status = 'SENDING', scheduled_at = COALESCE(scheduled_at, now()), updated_at = now()
       WHERE id = $1 AND status = 'SCHEDULED'
       RETURNING id, created_by, title, content, type, channel, audience_type, audience_role_id,
                 attachment, action_path, scheduled_at, status, sent_at, created_at, updated_at, dedupe_key
       ) SELECT * FROM claimed`,
      [id],
    );
    return rows[0] ?? null;
  }

  /** Recheck queued daily reminders after downtime or a preferences change. */
  async isDailyReminderEligible(userId: string, dedupeKey: string, channel: string, asOf = new Date()): Promise<boolean> {
    const [row] = await this.dataSource.query<Array<{ eligible: boolean }>>(
      `SELECT EXISTS (
        SELECT 1 FROM users u JOIN roles r ON r.id=u.role_id
        JOIN learning_goals g ON g.user_id=u.id AND g.status='ACTIVE'
        LEFT JOIN learner_preferences pref ON pref.user_id=u.id
        WHERE u.id=$1 AND u.status='ACTIVE' AND u.deleted_at IS NULL AND r.code='STUDENT'
          AND COALESCE(pref.reminder_enabled,true)
          AND ($3 <> 'EMAIL' OR COALESCE(pref.email_reminder_enabled,false))
          AND $2 = 'reminder:' || u.id::text || ':' || ($4::timestamptz AT TIME ZONE u.timezone)::date::text || ':' || $3
          AND ($4::timestamptz AT TIME ZONE g.timezone)::date BETWEEN g.start_date AND g.start_date+g.duration_days-1
          AND EXISTS (SELECT 1 FROM study_plans p JOIN study_plan_items i ON i.plan_id=p.id
            WHERE p.goal_id=g.id AND i.scheduled_on=($4::timestamptz AT TIME ZONE g.timezone)::date
              AND i.completed_at IS NULL AND i.done_count<i.target_count)
      ) eligible`, [userId, dedupeKey, channel, asOf],
    );
    return row.eligible;
  }

  async findScheduledRecipients(notificationId: string): Promise<ScheduledNotificationRecipientRow[]> {
    return this.dataSource.query<ScheduledNotificationRecipientRow[]>(
      `SELECT r.id AS recipient_id, r.user_id, u.email,
              (u.id IS NOT NULL AND u.status = 'ACTIVE' AND u.deleted_at IS NULL) AS is_active
       FROM notification_recipients r
       LEFT JOIN users u ON u.id = r.user_id
       WHERE r.notification_id = $1 AND r.delivery_status = 'PENDING'
       ORDER BY r.created_at ASC`,
      [notificationId],
    );
  }

  async markRecipientDelivered(recipientId: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE notification_recipients
       SET delivery_status = 'DELIVERED', delivered_at = now(), error_code = NULL, updated_at = now()
       WHERE id = $1 AND delivery_status = 'PENDING'`,
      [recipientId],
    );
  }

  async markRecipientFailed(recipientId: string, errorCode: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE notification_recipients
       SET delivery_status = 'FAILED', error_code = $2, updated_at = now()
       WHERE id = $1 AND delivery_status = 'PENDING'`,
      [recipientId, errorCode.slice(0, 100)],
    );
  }

  async completeScheduledNotification(notificationId: string): Promise<number> {
    const rows = await this.dataSource.query<Array<{ delivered_count: number }>>(
      `WITH counts AS (
         SELECT count(*) FILTER (WHERE delivery_status = 'DELIVERED')::int AS delivered_count
         FROM notification_recipients
         WHERE notification_id = $1
       ), updated AS (
         UPDATE notifications
         SET status = CASE WHEN counts.delivered_count > 0 THEN 'SENT'::notification_status ELSE 'FAILED'::notification_status END,
             sent_at = CASE WHEN counts.delivered_count > 0 THEN now() ELSE sent_at END,
             updated_at = now()
         FROM counts
         WHERE id = $1
         RETURNING counts.delivered_count
       )
       SELECT delivered_count FROM updated`,
      [notificationId],
    );
    return rows[0]?.delivered_count ?? 0;
  }

  async failScheduledNotification(notificationId: string, errorCode: string): Promise<void> {
    await this.dataSource.transaction(async manager => {
      await manager.query(
        `UPDATE notification_recipients
         SET delivery_status = 'FAILED', error_code = $2, updated_at = now()
         WHERE notification_id = $1 AND delivery_status = 'PENDING'`,
        [notificationId, errorCode.slice(0, 100)],
      );
      await manager.query(
        `UPDATE notifications SET status = 'FAILED', updated_at = now() WHERE id = $1`,
        [notificationId],
      );
    });
  }

  async findNotificationDeliveries(notificationId: string): Promise<NotificationDeliveryRow[]> {
    return this.dataSource.query<NotificationDeliveryRow[]>(
      `SELECT r.id AS recipient_id, r.user_id, n.id AS notification_id, n.title, n.content,
              n.type, n.channel, n.action_path, n.attachment, r.delivered_at, r.read_at, r.created_at
       FROM notification_recipients r
       JOIN notifications n ON n.id = r.notification_id
       WHERE r.notification_id = $1 AND r.delivery_status = 'DELIVERED' AND r.dismissed_at IS NULL`,
      [notificationId],
    );
  }

  async deleteNotification(id: string): Promise<boolean> {
    await this.dataSource.query(`DELETE FROM notifications WHERE id = $1`, [id]);
    return true;
  }

  // --- USER INBOX METHODS ---

  async findUserInbox(userId: string, query: QueryUserNotificationDto): Promise<{ data: UserNotificationInboxRow[]; total: number }> {
    const values: unknown[] = [userId];
    const where: string[] = ["r.user_id = $1", "n.channel = 'IN_APP'", "r.delivery_status = 'DELIVERED'", 'r.dismissed_at IS NULL'];

    if (query.unreadOnly) {
      where.push('r.read_at IS NULL');
    }

    const whereSql = where.join(' AND ');
    const offset = (query.page - 1) * query.pageSize;
    const limitParam = `$${values.length + 1}`;
    const offsetParam = `$${values.length + 2}`;

    const [rows, countRows] = await Promise.all([
      this.dataSource.query<UserNotificationInboxRow[]>(
        `SELECT r.id AS recipient_id, n.id AS notification_id, n.title, n.content,
                n.type, n.channel, n.action_path, n.attachment, r.delivered_at, r.read_at, r.created_at
         FROM notification_recipients r
         JOIN notifications n ON n.id = r.notification_id
         WHERE ${whereSql}
         ORDER BY r.created_at DESC
         LIMIT ${limitParam} OFFSET ${offsetParam}`,
        [...values, query.pageSize, offset],
      ),
      this.dataSource.query<Array<{ total: string }>>(
        `SELECT count(*)::text AS total
         FROM notification_recipients r
         JOIN notifications n ON n.id = r.notification_id
         WHERE ${whereSql}`,
        values,
      ),
    ]);

    return {
      data: rows,
      total: Number(countRows[0]?.total ?? 0),
    };
  }

  async countUnread(userId: string): Promise<number> {
    const rows = await this.dataSource.query<Array<{ count: string }>>(
      `SELECT count(*)::text AS count
       FROM notification_recipients r
       JOIN notifications n ON n.id = r.notification_id
       WHERE r.user_id = $1 AND n.channel = 'IN_APP' AND r.delivery_status = 'DELIVERED'
         AND r.read_at IS NULL AND r.dismissed_at IS NULL`,
      [userId],
    );
    return Number(rows[0]?.count ?? 0);
  }

  async markAsRead(userId: string, recipientOrNotifId: string): Promise<boolean> {
    await this.dataSource.query(
      `UPDATE notification_recipients r
       SET read_at = COALESCE(read_at, now()), updated_at = now()
       WHERE user_id = $1 AND delivery_status = 'DELIVERED' AND (id = $2 OR notification_id = $2)
         AND EXISTS (SELECT 1 FROM notifications n WHERE n.id = r.notification_id AND n.channel = 'IN_APP')`,
      [userId, recipientOrNotifId],
    );
    return true;
  }

  async markAllAsRead(userId: string): Promise<boolean> {
    await this.dataSource.query(
      `UPDATE notification_recipients r
       SET read_at = COALESCE(read_at, now()), updated_at = now()
       WHERE user_id = $1 AND delivery_status = 'DELIVERED' AND read_at IS NULL AND dismissed_at IS NULL
         AND EXISTS (SELECT 1 FROM notifications n WHERE n.id = r.notification_id AND n.channel = 'IN_APP')`,
      [userId],
    );
    return true;
  }

  async dismissNotification(userId: string, recipientOrNotifId: string): Promise<boolean> {
    await this.dataSource.query(
      `UPDATE notification_recipients r
       SET dismissed_at = now(), updated_at = now()
       WHERE user_id = $1 AND delivery_status = 'DELIVERED' AND (id = $2 OR notification_id = $2)
         AND EXISTS (SELECT 1 FROM notifications n WHERE n.id = r.notification_id AND n.channel = 'IN_APP')`,
      [userId, recipientOrNotifId],
    );
    return true;
  }

  private async insertRecipients(
    manager: EntityManager,
    notification: NotificationRow,
    targetUserIds: string[] | undefined,
    deliveryStatus: 'PENDING' | 'DELIVERED',
  ): Promise<number> {
    let usersSql = '';
    const params: unknown[] = [notification.id];
    if (notification.audience_type === 'ALL') {
      usersSql = `SELECT id FROM users WHERE status = 'ACTIVE' AND deleted_at IS NULL`;
    } else if (notification.audience_type === 'ROLE' && notification.audience_role_id) {
      params.push(notification.audience_role_id);
      usersSql = `SELECT id FROM users WHERE role_id = $2 AND status = 'ACTIVE' AND deleted_at IS NULL`;
    } else if (targetUserIds && targetUserIds.length > 0) {
      params.push(targetUserIds);
      usersSql = `SELECT id FROM users WHERE id = ANY($2::uuid[]) AND status = 'ACTIVE' AND deleted_at IS NULL`;
    } else {
      return 0;
    }

    const deliveredAt = deliveryStatus === 'DELIVERED' ? 'now()' : 'NULL';
    const rows = await manager.query<Array<{ count: number }>>(
      `WITH inserted AS (
         INSERT INTO notification_recipients (notification_id, user_id, delivery_status, delivered_at)
         SELECT $1, selected.id, '${deliveryStatus}', ${deliveredAt}
         FROM (${usersSql}) selected
         ON CONFLICT (notification_id, user_id) DO NOTHING
         RETURNING 1
       )
       SELECT count(*)::int AS count FROM inserted`,
      params,
    );
    return rows[0]?.count ?? 0;
  }
}
