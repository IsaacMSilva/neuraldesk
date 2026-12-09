import { defineConfig } from 'drizzle-kit';

// Só gera o SQL das migrações a partir de src/server/schema.ts; nunca conecta a um banco.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/server/schema.ts',
  out: './drizzle',
});
