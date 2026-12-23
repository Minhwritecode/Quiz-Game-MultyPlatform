import type { Question, QuestionSet } from '@/core/domain/models';

export const SAMPLE_QUIZ_CSV = [
  '"Quiz Title","Quiz Description","Question Title","Time Limit (sec)","Option 1","Option 1 is Correct","Option 2","Option 2 is Correct","Option 3","Option 3 is Correct","Option 4","Option 4 is Correct","Explanation","Code Snippet"',
  '"Kiến thức Tổng hợp Papyrus","Bộ câu hỏi mẫu nhập nhanh từ CSV.","Thủ đô của nước Pháp là thành phố nào?","15","Berlin","FALSE","Madrid","FALSE","Paris","TRUE","Rome","FALSE","Paris là thủ đô của Pháp.",""',
  '"","","Hành tinh nào được mệnh danh là Hành tinh Đỏ?","20","Trái Đất","FALSE","Sao Hỏa","TRUE","Sao Mộc","FALSE","Sao Kim","FALSE","Bề mặt Sao Hỏa có màu đỏ.",""',
  '"","","Ngôn ngữ nào chạy trực tiếp trong mọi trình duyệt web hiện đại?","15","JavaScript","TRUE","Rust","FALSE","Swift","FALSE","C++","FALSE","Trình duyệt thực thi JavaScript.",""',
].join('\n');

/** RFC-4180 parser that preserves quoted commas/newlines and rejects broken quotes. */
export function parseCsvRows(raw: string): string[][] {
  const text = raw.replace(/^\uFEFF/, '');
  if (!text.trim()) return [];

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  let afterQuote = false;
  const pushCell = () => {
    row.push(cell.trim());
    cell = '';
    afterQuote = false;
  };
  const pushRow = () => {
    pushCell();
    if (row.some((value) => value.length > 0)) rows.push(row);
    row = [];
  };

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!;
    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          inQuotes = false;
          afterQuote = true;
        }
      } else {
        if (char === '\r' && text[index + 1] === '\n') {
          cell += '\n';
          index += 1;
        } else {
          cell += char;
        }
      }
      continue;
    }
    if (afterQuote && char !== ',' && char !== '\n' && char !== '\r' && char !== ' ' && char !== '\t') {
      throw new Error('CSV có dấu ngoặc kép không hợp lệ.');
    }
    if (char === '"') {
      if (cell.trim()) throw new Error('CSV có dấu ngoặc kép không hợp lệ.');
      cell = '';
      inQuotes = true;
    } else if (char === ',') {
      pushCell();
    } else if (char === '\n' || char === '\r') {
      pushRow();
      if (char === '\r' && text[index + 1] === '\n') index += 1;
    } else if (!afterQuote || (char !== ' ' && char !== '\t')) {
      cell += char;
    }
  }
  if (inQuotes) throw new Error('CSV chưa đóng dấu ngoặc kép.');
  pushRow();
  return rows;
}

function escapeCsvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

export interface CsvImportResult {
  title: string;
  subject: string;
  questions: Question[];
  skippedRows: number;
}

function isTrue(value: string | undefined): boolean {
  return ['true', '1', 'yes', 'y', 'đúng', 'correct'].includes((value ?? '').trim().toLowerCase());
}

function parseCorrectIndex(value: string | undefined): number | null {
  const normalized = (value ?? '').trim().toUpperCase();
  if (/^[A-D]$/.test(normalized)) return normalized.charCodeAt(0) - 65;
  return /^[1-4]$/.test(normalized) ? Number(normalized) - 1 : null;
}

export function parseQuizCsv(raw: string, fallbackTitle = 'Bộ câu hỏi nhập từ CSV'): CsvImportResult {
  const rows = parseCsvRows(raw);
  if (rows.length < 2) throw new Error('File CSV cần có ít nhất một dòng tiêu đề và một dòng câu hỏi.');

  const header = rows[0]!.map((value) => value.trim().toLowerCase());
  const isRichFormat = header.some((value) => value.includes('option 1 is correct'))
    || (header.length >= 12 && header.some((value) => value.includes('question title')));

  let title = fallbackTitle;
  let subject = 'CSV Import';
  const questions: Question[] = [];
  let skippedRows = 0;

  for (let rowIndex = 1; rowIndex < rows.length; rowIndex += 1) {
    const columns = rows[rowIndex]!;
    if (isRichFormat) {
      if (columns[0]) title = columns[0];
      if (columns[1] && subject === 'CSV Import') subject = columns[1].slice(0, 60);
      const content = columns[2] ?? '';
      const options = [columns[4] ?? '', columns[6] ?? '', columns[8] ?? '', columns[10] ?? ''].map((value) => value.trim());
      const flags = [columns[5], columns[7], columns[9], columns[11]].map(isTrue);
      const correctChoices = flags.flatMap((value, index) => value ? [index] : []);
      if (!content.trim() || options.some((value) => !value) || new Set(options).size !== 4 || correctChoices.length !== 1) {
        skippedRows += 1;
        continue;
      }
      questions.push({
        id: `csv-${Date.now()}-${rowIndex}`,
        content: content.trim(),
        options,
        correctIndex: correctChoices[0]!,
        explanation: (columns[12] ?? '').trim(),
        ...(columns[13]?.trim() ? { codeSnippet: columns[13].trim() } : {}),
        position: questions.length,
      });
      continue;
    }

    const content = columns[0] ?? '';
    const options = [columns[1] ?? '', columns[2] ?? '', columns[3] ?? '', columns[4] ?? ''].map((value) => value.trim());
    const correctIndex = parseCorrectIndex(columns[5]);
    if (!content.trim() || options.some((value) => !value) || new Set(options).size !== 4 || correctIndex === null) {
      skippedRows += 1;
      continue;
    }
    questions.push({
      id: `csv-${Date.now()}-${rowIndex}`,
      content: content.trim(),
      options,
      correctIndex,
      explanation: (columns[6] ?? '').trim(),
      ...(columns[7]?.trim() ? { codeSnippet: columns[7].trim() } : {}),
      position: questions.length,
    });
  }

  if (questions.length === 0) throw new Error(`Không tìm thấy câu hỏi CSV hợp lệ (${skippedRows} dòng bị bỏ qua).`);
  return { title, subject, questions, skippedRows };
}

export function exportQuestionSetToCsv(set: QuestionSet): string {
  const header = [
    'Quiz Title', 'Quiz Description', 'Question Title', 'Time Limit (sec)',
    'Option 1', 'Option 1 is Correct', 'Option 2', 'Option 2 is Correct',
    'Option 3', 'Option 3 is Correct', 'Option 4', 'Option 4 is Correct',
    'Explanation', 'Code Snippet',
  ].map(escapeCsvCell).join(',');

  const lines = set.questions.map((question, index) => [
    index === 0 ? set.title : '',
    index === 0 ? set.subject : '',
    question.content,
    '20',
    question.options[0] ?? '', question.correctIndex === 0 ? 'TRUE' : 'FALSE',
    question.options[1] ?? '', question.correctIndex === 1 ? 'TRUE' : 'FALSE',
    question.options[2] ?? '', question.correctIndex === 2 ? 'TRUE' : 'FALSE',
    question.options[3] ?? '', question.correctIndex === 3 ? 'TRUE' : 'FALSE',
    question.explanation ?? '', question.codeSnippet ?? '',
  ].map(escapeCsvCell).join(','));

  return '\uFEFF' + [header, ...lines].join('\r\n');
}
