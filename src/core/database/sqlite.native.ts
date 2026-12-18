import * as SQLite from 'expo-sqlite';
import type { Question, Attempt, QuestionSet, StudyProgress, SyncItem } from '@/core/domain/models';

let database: SQLite.SQLiteDatabase | null = null;

export function getLocalDatabase(): SQLite.SQLiteDatabase {
  database ??= SQLite.openDatabaseSync('papyrus.db');
  database.execSync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS question_sets (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL,
      subject TEXT NOT NULL,
      tags_json TEXT NOT NULL DEFAULT '[]',
      source_document_id TEXT,
      updated_at TEXT NOT NULL,
      sync_status TEXT NOT NULL DEFAULT 'synced',
      is_deleted INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS questions (
      id TEXT PRIMARY KEY NOT NULL,
      set_id TEXT NOT NULL,
      content TEXT NOT NULL,
      options_json TEXT NOT NULL,
      correct_index INTEGER NOT NULL,
      explanation TEXT NOT NULL,
      position INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sync_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      operation TEXT NOT NULL,
      payload TEXT NOT NULL,
      retry_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS attempts (
      id TEXT PRIMARY KEY NOT NULL,
      question_set_id TEXT NOT NULL,
      score INTEGER NOT NULL,
      correct_count INTEGER NOT NULL,
      total INTEGER NOT NULL,
      started_at TEXT NOT NULL,
      finished_at TEXT NOT NULL,
      status TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS attempt_answers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      attempt_id TEXT NOT NULL,
      question_id TEXT NOT NULL,
      chosen_index INTEGER,
      is_correct INTEGER NOT NULL,
      time_ms INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS study_progress (
      question_set_id TEXT PRIMARY KEY NOT NULL,
      progress_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  const columns = new Set(database.getAllSync<{ name: string }>('PRAGMA table_info(question_sets)').map(column => column.name));
  if (!columns.has('tags_json')) database.execSync("ALTER TABLE question_sets ADD COLUMN tags_json TEXT NOT NULL DEFAULT '[]'");
  if (!columns.has('source_document_id')) database.execSync('ALTER TABLE question_sets ADD COLUMN source_document_id TEXT');
  if (!database.getAllSync<{ name: string }>('PRAGMA table_info(questions)').some(c => c.name === 'origin')) {
    database.execSync('ALTER TABLE questions ADD COLUMN origin TEXT');
  }
  return database;
}

type QuestionSetRow = { id: string; title: string; subject: string; tags_json: string; source_document_id: string | null; updated_at: string; sync_status: QuestionSet['syncStatus'] };
type QuestionRow = { origin: Question['origin'] | null; id: string; set_id: string; content: string; options_json: string; correct_index: number; explanation: string; position: number };

export async function loadQuestionSets(): Promise<QuestionSet[]> {
  const db = getLocalDatabase();
  const sets = db.getAllSync<QuestionSetRow>('SELECT id, title, subject, tags_json, source_document_id, updated_at, sync_status FROM question_sets WHERE is_deleted = 0 ORDER BY updated_at DESC');
  return sets.map((set) => ({
    id: set.id,
    title: set.title,
    subject: set.subject,
    tags: JSON.parse(set.tags_json) as string[],
    sourceDocumentId: set.source_document_id,
    updatedAt: set.updated_at,
    syncStatus: set.sync_status,
    questions: db.getAllSync<QuestionRow>('SELECT id, set_id, content, options_json, correct_index, explanation, origin, position FROM questions WHERE set_id = ? ORDER BY position ASC', set.id).map((question) => ({
      id: question.id,
      content: question.content,
      options: JSON.parse(question.options_json) as string[],
      correctIndex: question.correct_index,
      explanation: question.explanation,
      origin: question.origin ?? undefined,
      position: question.position,
    })),
  }));
}

export async function persistQuestionSet(questionSet: QuestionSet): Promise<void> {
  const db = getLocalDatabase();
  db.withTransactionSync(() => {
    const existing = db.getFirstSync<{ id: string }>('SELECT id FROM question_sets WHERE id = ? LIMIT 1', questionSet.id);
    const operation = existing ? 'update' : 'insert';
    db.runSync(
      'INSERT OR REPLACE INTO question_sets (id, title, subject, tags_json, source_document_id, updated_at, sync_status, is_deleted) VALUES (?, ?, ?, ?, ?, ?, ?, 0)',
      questionSet.id, questionSet.title, questionSet.subject, JSON.stringify(questionSet.tags ?? []), questionSet.sourceDocumentId ?? null, questionSet.updatedAt, questionSet.syncStatus,
    );
    db.runSync('DELETE FROM questions WHERE set_id = ?', questionSet.id);
    for (const question of questionSet.questions) {
      db.runSync(
        'INSERT INTO questions (id, set_id, content, options_json, correct_index, explanation, position, origin) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        question.id, questionSet.id, question.content, JSON.stringify(question.options), question.correctIndex, question.explanation, question.position, question.origin ?? null,
      );
    }
    db.runSync('DELETE FROM sync_queue WHERE entity = ? AND entity_id = ?', 'question_sets', questionSet.id);
    db.runSync(
      'INSERT INTO sync_queue (entity, entity_id, operation, payload, created_at) VALUES (?, ?, ?, ?, ?)',
      'question_sets', questionSet.id, operation, JSON.stringify(questionSet), new Date().toISOString(),
    );
  });
}

export async function removeQuestionSet(questionSetId: string): Promise<void> {
  const db = getLocalDatabase();
  db.withTransactionSync(() => {
    const current = db.getFirstSync<{ id: string; title: string }>('SELECT id, title FROM question_sets WHERE id = ? AND is_deleted = 0', questionSetId);
    if (!current) return;
    db.runSync('UPDATE question_sets SET is_deleted = 1 WHERE id = ?', questionSetId);
    db.runSync('DELETE FROM sync_queue WHERE entity = ? AND entity_id = ?', 'question_sets', questionSetId);
    db.runSync('INSERT INTO sync_queue (entity, entity_id, operation, payload, created_at) VALUES (?, ?, ?, ?, ?)',
      'question_sets', questionSetId, 'delete', JSON.stringify({ id: questionSetId, title: current.title }), new Date().toISOString());
  });
}

export async function saveAttempt(attempt: Attempt): Promise<void> {
  const db = getLocalDatabase();
  db.withTransactionSync(() => {
    db.runSync(
      'INSERT OR REPLACE INTO attempts (id, question_set_id, score, correct_count, total, started_at, finished_at, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      attempt.id, attempt.questionSetId, attempt.score, attempt.correctCount, attempt.total, attempt.startedAt, attempt.finishedAt, attempt.status,
    );
    db.runSync('DELETE FROM attempt_answers WHERE attempt_id = ?', attempt.id);
    for (const answer of attempt.answers) {
      db.runSync(
        'INSERT INTO attempt_answers (attempt_id, question_id, chosen_index, is_correct, time_ms) VALUES (?, ?, ?, ?, ?)',
        attempt.id, answer.questionId, answer.chosenIndex, answer.isCorrect ? 1 : 0, answer.timeMs,
      );
    }
    db.runSync('DELETE FROM sync_queue WHERE entity = ? AND entity_id = ?', 'attempts', attempt.id);
    db.runSync(
      'INSERT INTO sync_queue (entity, entity_id, operation, payload, created_at) VALUES (?, ?, ?, ?, ?)',
      'attempts', attempt.id, 'insert', JSON.stringify(attempt), new Date().toISOString(),
    );
  });
}

export async function getLatestAttempt(questionSetId: string): Promise<Attempt | null> {
  const db = getLocalDatabase();
  const rows = db.getAllSync<{ id: string; question_set_id: string; score: number; correct_count: number; total: number; started_at: string; finished_at: string; status: 'completed' }>(
    'SELECT id, question_set_id, score, correct_count, total, started_at, finished_at, status FROM attempts WHERE question_set_id = ? ORDER BY finished_at DESC LIMIT 1',
    questionSetId,
  );
  const row = rows[0];
  if (!row) return null;
  const answers = db.getAllSync<{ question_id: string; chosen_index: number | null; is_correct: number; time_ms: number }>(
    'SELECT question_id, chosen_index, is_correct, time_ms FROM attempt_answers WHERE attempt_id = ? ORDER BY id ASC',
    row.id,
  );
  return {
    id: row.id,
    questionSetId: row.question_set_id,
    score: row.score,
    correctCount: row.correct_count,
    total: row.total,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    status: row.status,
    answers: answers.map((answer) => ({ questionId: answer.question_id, chosenIndex: answer.chosen_index, isCorrect: answer.is_correct === 1, timeMs: answer.time_ms })),
  };
}

type AttemptRow = { id: string; question_set_id: string; score: number; correct_count: number; total: number; started_at: string; finished_at: string; status: 'completed' };

function readAttempt(row: AttemptRow): Attempt {
  const answers = getLocalDatabase().getAllSync<{ question_id: string; chosen_index: number | null; is_correct: number; time_ms: number }>(
    'SELECT question_id, chosen_index, is_correct, time_ms FROM attempt_answers WHERE attempt_id = ? ORDER BY id ASC', row.id,
  );
  return {
    id: row.id, questionSetId: row.question_set_id, score: row.score,
    correctCount: row.correct_count, total: row.total, startedAt: row.started_at,
    finishedAt: row.finished_at, status: row.status,
    answers: answers.map((answer) => ({ questionId: answer.question_id, chosenIndex: answer.chosen_index, isCorrect: answer.is_correct === 1, timeMs: answer.time_ms })),
  };
}

export async function getAttempt(attemptId: string): Promise<Attempt | null> {
  const row = getLocalDatabase().getFirstSync<AttemptRow>(
    'SELECT id, question_set_id, score, correct_count, total, started_at, finished_at, status FROM attempts WHERE id = ?', attemptId,
  );
  return row ? readAttempt(row) : null;
}

export async function listAttempts(): Promise<Attempt[]> {
  const rows = getLocalDatabase().getAllSync<AttemptRow>(
    'SELECT id, question_set_id, score, correct_count, total, started_at, finished_at, status FROM attempts ORDER BY finished_at DESC',
  );
  return rows.map(readAttempt);
}

export async function getProgress(questionSetId: string): Promise<StudyProgress | null> {
  const row = getLocalDatabase().getFirstSync<{ progress_json: string }>(
    'SELECT progress_json FROM study_progress WHERE question_set_id = ?', questionSetId,
  );
  if (!row) return null;
  try { return JSON.parse(row.progress_json) as StudyProgress; } catch { return null; }
}

export async function listProgress(): Promise<StudyProgress[]> {
  return getLocalDatabase().getAllSync<{ progress_json: string }>(
    'SELECT progress_json FROM study_progress ORDER BY updated_at DESC',
  ).flatMap((row) => {
    try { return [JSON.parse(row.progress_json) as StudyProgress]; } catch { return []; }
  });
}

export async function saveProgress(progress: StudyProgress): Promise<void> {
  getLocalDatabase().runSync(
    'INSERT OR REPLACE INTO study_progress (question_set_id, progress_json, updated_at) VALUES (?, ?, ?)',
    progress.questionSetId, JSON.stringify(progress), progress.updatedAt,
  );
}

export async function clearProgress(questionSetId: string): Promise<void> {
  getLocalDatabase().runSync('DELETE FROM study_progress WHERE question_set_id = ?', questionSetId);
}

type SyncItemRow = { id: number; entity: string; entity_id: string; operation: SyncItem['operation']; payload: string; created_at: string; retry_count: number };

export async function loadSyncItems(): Promise<SyncItem[]> {
  const db = getLocalDatabase();
  return db.getAllSync<SyncItemRow>('SELECT id, entity, entity_id, operation, payload, created_at, retry_count FROM sync_queue ORDER BY created_at ASC, id ASC').map((item) => ({
    id: item.id,
    entity: item.entity,
    entityId: item.entity_id,
    operation: item.operation,
    payload: JSON.parse(item.payload) as Record<string, unknown>,
    createdAt: item.created_at,
    retryCount: item.retry_count,
  }));
}

export async function acknowledgeSyncItem(id: number): Promise<void> {
  getLocalDatabase().runSync('DELETE FROM sync_queue WHERE id = ?', id);
}

export async function markSyncItemRetry(id: number): Promise<void> {
  getLocalDatabase().runSync('UPDATE sync_queue SET retry_count = retry_count + 1 WHERE id = ?', id);
}
