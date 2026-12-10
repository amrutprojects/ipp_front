import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Card } from './common';
import type { Chain, DashboardFigures } from './types';
import { applicationsPath, batchesPath, fmt } from './utils';
import { HBars, MeterList, MonthLine, PairBars, TargetMeter, type Series } from './DashboardCharts';

/*
 * The dashboards of the Head Office, the COEP and the Divisional Officer. Their figures come from GET /dashboard; what
 * SARTHI does not record (attendance, assessments and their scores, certification, placement) shows 0, and the note
 * under the charts says so. The placement target is the programme's 80%. A figure SARTHI records opens its list (the
 * applications or batches it counts); one it does not record opens nothing. With a centre chosen (centre = its code) every
 * figure is of that centre, and the list it opens is filtered by it.
 */
const NOT_RECORDED = 0;
const PLACEMENT_TARGET = 80;

/* Maharashtra's six revenue divisions, in the order the programme reports them. */
const DIVISIONS = ['Pune', 'Chhatrapati Sambhajinagar', 'Nashik', 'Konkan', 'Nagpur', 'Amravati'];

const CERTIFIED: Series = { name: 'Certified', tone: 's1' };
const PLACED: Series = { name: 'Placed', tone: 's2' };
const ENROLLED: Series = { name: 'Enrolled', tone: 's2' };

type Open = keyof NonNullable<DashboardFigures['open']>;

/*
 * What a figure opens, said on hover and read out: "Open the list of …", and, when the user may see only part of it (a
 * Head Officer sees a form once it reaches the final level), how many of them the list holds.
 */
function opens(figures: DashboardFigures, key: Open, value: number, what: string): { hint: string; part?: number } {
  const open = figures.open?.[key];
  return open !== undefined && open < value
    ? { hint: `Open ${what}: you see ${fmt(open)} of these ${fmt(value)}, the ones that have reached your level`, part: open }
    : { hint: `Open ${what}` };
}

/* A figure: a link to its list (to), or, for what SARTHI does not record, just the figure. */
function Tile({
  label,
  value,
  sub,
  hero,
  to,
  open,
}: {
  label: string;
  value: string | number;
  sub?: ReactNode;
  hero?: boolean;
  to?: string;
  open?: { hint: string; part?: number };
}) {
  const className = 'kpi' + (hero ? ' hero' : '') + (to ? ' link' : '');
  const body = (
    <>
      <div className="kpi-t">{label}</div>
      <div className="kpi-v">{typeof value === 'number' ? fmt(value) : value}</div>
      {sub || open?.part !== undefined ? (
        <div className="kpi-d">
          {sub}
          {open?.part !== undefined ? ` · ${fmt(open.part)} you see` : null}
        </div>
      ) : null}
    </>
  );
  if (!to) return <div className={className}>{body}</div>;
  return (
    <Link to={to} title={open?.hint} className={className}>
      {body}
      {open ? <span className="sr-only">{open.hint}</span> : null}
    </Link>
  );
}

/* The figures, and the centre they are of (its code; undefined = every centre). */
interface FiguresProps {
  figures: DashboardFigures;
  centre?: string;
  /* The officer levels that are on: a level that is off has no figure. */
  chain?: Chain;
}

function Pipeline({ figures, centre, chain }: FiguresProps) {
  const p = figures.pipeline;
  const row = (label: string, key: Open, value: number, to: string, what: string) => ({
    label,
    value,
    to,
    hint: opens(figures, key, value, what).hint,
  });
  return (
    <Card title="Approval pipeline" sub="Where the forms are now · click to open">
      <HBars
        label="Approval pipeline"
        rows={[
          row('Applications', 'received', p.received, applicationsPath({ centre }), 'every application'),
          row(
            'Auditor approved',
            'auditorApproved',
            p.auditorApproved,
            applicationsPath({ past: 'AUDITOR', centre }),
            'the forms the Auditor approved',
          ),
          ...(chain?.division === false ? [] : [row(
            'Division approved',
            'divisionApproved',
            p.divisionApproved,
            applicationsPath({ past: 'DIVISION', centre }),
            'the forms the Divisional Officers approved',
          )]),
          ...(chain?.coep === false ? [] : [row('COEP approved', 'coepApproved', p.coepApproved, applicationsPath({ past: 'COEP', centre }), 'the forms the COEP approved')]),
          row(
            'SARTHI HO approved',
            'finalApproved',
            p.finalApproved,
            applicationsPath({ stage: 'APPROVED', centre }),
            'the final approved forms',
          ),
        ]}
      />
    </Card>
  );
}

function Placement() {
  return (
    <Card title={`Placement vs ${PLACEMENT_TARGET}% target`}>
      <TargetMeter part={NOT_RECORDED} whole={NOT_RECORDED} target={PLACEMENT_TARGET} partLabel="placed" wholeLabel="certified" />
    </Card>
  );
}

/* Applications, Approved, Batches, Avg. attendance, Certified, Placed. */
function ProgrammeTiles({ figures, centre }: FiguresProps) {
  return (
    <div className="dash-kpis mb14">
      <Tile
        label="Applications"
        value={figures.pipeline.received}
        sub="Received from IPP"
        to={applicationsPath({ centre })}
        open={opens(figures, 'received', figures.pipeline.received, 'every application')}
      />
      <Tile
        label="Approved"
        value={figures.pipeline.finalApproved}
        sub="Final approved"
        to={applicationsPath({ stage: 'APPROVED', centre })}
        open={opens(figures, 'finalApproved', figures.pipeline.finalApproved, 'the final approved applications')}
      />
      <Tile
        label="Batches"
        value={figures.batches.total}
        sub={`${fmt(figures.batches.ongoing)} ongoing · ${fmt(figures.batches.ended)} ended`}
        to={batchesPath({ centre })}
        open={opens(figures, 'batches', figures.batches.total, 'the batches')}
      />
      <Tile label="Avg. attendance" value={`${NOT_RECORDED}%`} sub="Not recorded yet" />
      <Tile label="Certified" value={NOT_RECORDED} sub="Not recorded yet" />
      <Tile label="Placed" value={NOT_RECORDED} sub="Not recorded yet" hero />
    </div>
  );
}

const zeros = (labels: string[]) => labels.map((label) => ({ label, values: [NOT_RECORDED, NOT_RECORDED] as [number, number] }));

/* Statewide: the pipeline, certified vs placed by division, placement against the target. */
export function HeadOfficeDashboard({ figures, centre, chain }: FiguresProps) {
  return (
    <>
      <ProgrammeTiles figures={figures} centre={centre} />
      <div className="dash-charts">
        <Pipeline figures={figures} centre={centre} chain={chain} />
        <Card title="Division-wise: certified vs placed">
          <PairBars label="Division-wise: certified vs placed" series={[CERTIFIED, PLACED]} rows={zeros(DIVISIONS)} />
        </Card>
        <Placement />
      </div>
    </>
  );
}

/* The officer's districts (all divisions for a user not limited to districts): the same figures, district by district. */
export function DivisionDashboard({ figures, centre, chain }: FiguresProps) {
  const districts = figures.districts;
  return (
    <>
      <ProgrammeTiles figures={figures} centre={centre} />
      <div className="dash-charts">
        <Pipeline figures={figures} centre={centre} chain={chain} />
        {districts ? (
          <Card title="District-wise: certified vs placed">
            {districts.length ? (
              <PairBars
                label="District-wise: certified vs placed"
                series={[CERTIFIED, PLACED]}
                rows={zeros(districts.map((d) => d.name))}
              />
            ) : (
              <p className="muted fs12 oa-m0">No district is assigned to you yet.</p>
            )}
          </Card>
        ) : (
          <Card title="Division-wise: certified vs placed">
            <PairBars label="Division-wise: certified vs placed" series={[CERTIFIED, PLACED]} rows={zeros(DIVISIONS)} />
          </Card>
        )}
        <Placement />
      </div>
    </>
  );
}

/* Training, assessment and certification: ongoing batches, candidates in training, courses, attendance, certification. */
export function CoepDashboard({ figures, centre }: FiguresProps) {
  const pending = Math.max(0, figures.inTraining - NOT_RECORDED);
  /* In training: final approved, in an ongoing batch. Pending: of them, not certified (certification is not recorded: all). */
  const inTraining = applicationsPath({ stage: 'APPROVED', batchStatus: 'ONGOING', centre });
  const training = opens(figures, 'inTraining', figures.inTraining, 'the candidates in training');
  return (
    <>
      <div className="dash-kpis mb14">
        <Tile
          label="Batches ongoing"
          value={figures.batches.ongoing}
          sub={`of ${fmt(figures.batches.total)} · ${fmt(figures.batches.ended)} ended`}
          to={batchesPath({ status: 'ONGOING', centre })}
          open={opens(figures, 'ongoing', figures.batches.ongoing, 'the ongoing batches')}
        />
        <Tile
          label="Candidates in training"
          value={figures.inTraining}
          sub="Final approved, batch ongoing"
          to={inTraining}
          open={training}
        />
        <Tile label="Assessments done" value={NOT_RECORDED} sub="Not recorded yet" />
        <Tile label="Avg. score" value={`${NOT_RECORDED}%`} sub="Not recorded yet" />
        <Tile label="Certified" value={NOT_RECORDED} sub="Not recorded yet" hero />
        <Tile label="Pending" value={pending} sub="In training, not certified" to={inTraining} open={training} />
      </div>
      <div className="dash-charts lead-wide">
        <Card title="Course-wise: enrolled vs certified" sub="Enrolled = final approved · click to open">
          {figures.courses.length ? (
            <PairBars
              label="Course-wise: enrolled vs certified"
              series={[ENROLLED, CERTIFIED]}
              rows={figures.courses.map((c) => ({
                label: c.name,
                values: [c.enrolled, NOT_RECORDED] as [number, number],
                to: applicationsPath({ stage: 'APPROVED', course: c.name, centre }),
                hint: `Open the enrolled of ${c.name}`,
              }))}
            />
          ) : (
            <p className="muted fs12 oa-m0">No course yet: courses appear when IPP sends batches.</p>
          )}
        </Card>
        <Card title="Attendance by month">
          <MonthLine
            label="Attendance by month"
            points={['Month 1', 'Month 2', 'Month 3'].map((label) => ({ label, value: NOT_RECORDED }))}
          />
        </Card>
        <Card title="Certification status">
          <MeterList
            label="Certification status"
            rows={[
              { label: 'Certified', value: NOT_RECORDED },
              { label: 'In final assessment', value: NOT_RECORDED },
              { label: 'Pending', value: pending, to: inTraining, hint: training.hint },
            ]}
          />
        </Card>
      </div>
    </>
  );
}

/*
 * By centre (GET /dashboard's centres): each centre's applications, enrolled (final approved) and batches, over the same
 * scope as the figures above. A centre opens its applications; its enrolled and its batches open those lists.
 */
export function CentreBreakdown({ figures }: { figures: DashboardFigures }) {
  const centres = figures.centres;
  if (!centres) return null;
  return (
    <Card title="By centre" sub="Applications, enrolled and batches of each centre · click to open" flush>
      {centres.length ? (
        <div className="tbl-wrap">
          <table className="tbl" aria-label="By centre">
            <thead>
              <tr>
                <th>Centre</th>
                <th className="oa-num">Applications</th>
                <th className="oa-num">Enrolled</th>
                <th className="oa-num">Batches</th>
              </tr>
            </thead>
            <tbody>
              {centres.map((c) => (
                <tr key={c.code} className="norow">
                  <td>
                    <Link to={applicationsPath({ centre: c.code })}  title={`Open the applications of ${c.name}`}>
                      {c.name}
                    </Link>
                    <div className="mono fs12 muted">{c.code}</div>
                  </td>
                  <td className="oa-num">{fmt(c.applications)}</td>
                  <td className="oa-num">
                    <Link
                      to={applicationsPath({ stage: 'APPROVED', centre: c.code })}
                      
                      title={`Open the enrolled of ${c.name}`}
                    >
                      {fmt(c.enrolled)}
                      <span className="sr-only"> enrolled at {c.name}</span>
                    </Link>
                  </td>
                  <td className="oa-num">
                    <Link to={batchesPath({ centre: c.code })}  title={`Open the batches of ${c.name}`}>
                      {fmt(c.batches)}
                      <span className="sr-only"> batches of {c.name}</span>
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted fs12 oa-m0" style={{ padding: 16 }}>No centre yet: centres appear when IPP sends batches.</p>
      )}
    </Card>
  );
}
