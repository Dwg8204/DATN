// Public CDN responses allow anonymous CORS. Local attachment routes require a session cookie.
export function fetchAttachment(source, signal) {
  const url = new URL(source, window.location.href);
  const credentials = url.hostname === 'res.cloudinary.com' ? 'omit' : 'include';
  return fetch(url, { signal, credentials });
}

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export const isPreviewableWordDocument = (fileType, fileName = '') =>
  fileType === DOCX_MIME || fileType === 'application/msword' || /\.docx?$/i.test(fileName);

const SPREADSHEET_MIMES = new Set([
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

export const isPreviewableSpreadsheet = (fileType, fileName = '') =>
  SPREADSHEET_MIMES.has(fileType) || /\.(xlsx|xls)$/i.test(fileName);

export const isPreviewablePowerPoint = (fileType, fileName = '') =>
  fileType === PPTX_MIME || /\.pptx$/i.test(fileName);
