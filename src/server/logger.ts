import pino from 'pino';

/**
 * Logs em JSON. Nunca registre e-mail, senha, cookie, chave de API ou o conteúdo de mensagens e documentos:
 * use só ids e códigos. Os caminhos em "redact" são uma segunda barreira, caso alguém passe esses campos sem querer.
 */
export const logger = pino({
  level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === 'test' ? 'silent' : 'info'),
  redact: {
    paths: ['password', 'email', 'cookie', 'authorization', 'apiKey', 'content', 'text', 'req.headers.cookie', 'req.headers.authorization', '*.password', '*.email', '*.content', '*.apiKey'],
    censor: '[oculto]',
  },
});
