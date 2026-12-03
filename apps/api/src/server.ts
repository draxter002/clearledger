import { app } from './app.js';

const port = Number.parseInt(process.env.PORT ?? '3001', 10);

if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error('PORT must be an integer between 1 and 65535');
}

app.listen(port, '0.0.0.0', () => {
  console.info(`ClearLedger API listening on port ${port}`);
});
