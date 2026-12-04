import cookieParser from 'cookie-parser';
import express from 'express';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { authRouter } from './routes/auth.routes.js';
import { auditRouter } from './routes/audit.routes.js';
import { businessRouter } from './routes/business.routes.js';
import { caseRouter } from './routes/case.routes.js';
import { dashboardRouter } from './routes/dashboard.routes.js';
import { exportRouter } from './routes/export.routes.js';
import { monitoringRouter } from './routes/monitoring.routes.js';
import { rfiRouter } from './routes/rfi.routes.js';
import { rulesRouter } from './routes/rules.routes.js';
import { simulationRouter } from './routes/simulation.routes.js';

export const app = express();

app.disable('x-powered-by');
app.use((_request, response, next) => {
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});
app.use(express.json({ limit: '16kb' }));
app.use(cookieParser());

app.get('/health', (_request, response) => {
  response.status(200).json({ status: 'ok' });
});

app.use('/auth', authRouter);
app.use('/businesses', businessRouter);
app.use('/cases', caseRouter);
app.use('/audit', auditRouter);
app.use('/export', exportRouter);
app.use('/dashboard', dashboardRouter);
app.use('/monitoring', monitoringRouter);
app.use('/rfi', rfiRouter);
app.use('/rules', rulesRouter);
app.use('/simulate', simulationRouter);
app.use(notFoundHandler);
app.use(errorHandler);
