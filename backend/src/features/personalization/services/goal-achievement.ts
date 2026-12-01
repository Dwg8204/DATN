import {NotificationsRepository} from '../../notifications/repositories/notifications.repository';
import { EntityManager } from 'typeorm';
import { LearningGoalRow } from '../types/personalization.type';

/** Enqueue atomically; the existing notification worker delivers and emits after commit. */
export async function recordGoalAchievement(
  manager: EntityManager,
  goal: LearningGoalRow,
) {
  await NotificationsRepository.createForUser(manager,{title:'Bạn đã đạt số bài mục tiêu!',content:`Bạn đã hoàn thành ${goal.target_test_count} bài. Tiếp tục luyện tập hướng tới ${goal.target_cefr} hoặc kết thúc mục tiêu sớm trong trang cá nhân.`,type:'LEARNING_REMINDER',channel:'IN_APP',actionPath:'/profile/dashboard',dedupeKey:`goal-reached:${goal.id}:IN_APP`,userId:goal.user_id});
}
