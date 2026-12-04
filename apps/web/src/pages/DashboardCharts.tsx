import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DashboardStats } from '@clearledger/shared';
import styles from './DashboardCharts.module.css';

const riskColors = ['#55d6c2', '#eeb45a', '#f27b72'];
const statusLabels: Record<keyof DashboardStats['casesByStatus'], string> = {
  open: 'Open',
  in_review: 'In review',
  awaiting_information: 'Awaiting info',
  escalated: 'Escalated',
  resolved: 'Resolved',
  closed: 'Closed',
};

export function DashboardCharts({ stats }: { stats: DashboardStats }) {
  const riskData = [
    { name: 'Auto-approved', count: stats.riskDistribution.auto_approve },
    { name: 'Review', count: stats.riskDistribution.review },
    { name: 'Escalated', count: stats.riskDistribution.escalate },
  ];
  const caseData = Object.entries(stats.casesByStatus)
    .filter(([, count]) => count > 0)
    .map(([status, count]) => ({
      status: statusLabels[status as keyof typeof statusLabels],
      count,
    }));

  return (
    <div className={styles.charts}>
      <section className={styles.chartCard} aria-labelledby="risk-distribution-title">
        <div className={styles.chartHeading}>
          <div>
            <p className={styles.eyebrow}>Latest assessment per business</p>
            <h3 id="risk-distribution-title">Risk distribution</h3>
          </div>
        </div>
        {riskData.every((item) => item.count === 0) ? (
          <p className={styles.empty}>No risk assessments have been recorded.</p>
        ) : (
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={riskData}
                  dataKey="count"
                  innerRadius="58%"
                  nameKey="name"
                  outerRadius="82%"
                  paddingAngle={3}
                >
                  {riskData.map((item, index) => (
                    <Cell key={item.name} fill={riskColors[index]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        )}
        <ul className="visuallyHidden">
          {riskData.map((item) => (
            <li key={item.name}>
              {item.name}: {item.count}
            </li>
          ))}
        </ul>
      </section>
      <section className={styles.chartCard} aria-labelledby="case-status-title">
        <div className={styles.chartHeading}>
          <div>
            <p className={styles.eyebrow}>Work queue</p>
            <h3 id="case-status-title">Cases by status</h3>
          </div>
        </div>
        {caseData.length === 0 ? (
          <p className={styles.empty}>No cases have been opened.</p>
        ) : (
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={caseData} margin={{ top: 8, right: 12, bottom: 8, left: -20 }}>
                <CartesianGrid stroke="#2a3a3e" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="status" tick={{ fill: '#9aabaa', fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fill: '#9aabaa', fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#55d6c2" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
        <ul className="visuallyHidden">
          {Object.entries(stats.casesByStatus).map(([status, count]) => (
            <li key={status}>
              {statusLabels[status as keyof typeof statusLabels]}: {count}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
