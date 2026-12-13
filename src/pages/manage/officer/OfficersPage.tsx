import { useMemo, useState, type ReactNode } from 'react';
import { api } from '../../../api';
import { Modal } from '../../../components/ui';
import { useManage } from '../../../session';
import { DetailsDialog } from '../masters/shared';
import { officerApi } from './api';
import { ApprovalChainCard } from './ApprovalChainCard';
import { Badge, Callout, ForWhom, LoadProblem, Loading, OfficerShell, PageHead } from './common';
import DistrictPicker, { type DistrictOption } from './DistrictPicker';
import { officerDataChanged, useOfficerDistricts, useOfficers, useWrite } from './hooks';
import { plural } from './labels';
import { OFFICER_DISTRICTS_MAX, type DistrictWithoutOfficer, type Officer } from './types';
import { errorText } from './utils';

type Dialog = { type: 'view' | 'edit' | 'status' | 'unmap'; officer: Officer };

const districtTags = (o: Officer): ReactNode =>
  o.districts.length ? (
    <span className="oa-tags" style={{ minWidth: 160 }}>
      {o.districts.map((d) => (
        <span key={d.id} className="badge">
          {d.name}
        </span>
      ))}
    </span>
  ) : (
    <Badge tone="amber">No district</Badge>
  );

/* The districts of one Divisional Officer (Sarthi's OfficerDistrictsDrawer); saving replaces the whole list. */
function OfficerDistrictsDialog({
  officer,
  officers,
  withoutOfficer,
  onClose,
  onSaved,
}: {
  officer: Officer;
  officers: Officer[];
  withoutOfficer: DistrictWithoutOfficer[];
  onClose: () => void;
  onSaved: (text: string) => void;
}) {
  const districts = useOfficerDistricts();
  const save = useWrite(({ userId, districtIds }: { userId: string; districtIds: string[] }) => officerApi.setOfficerDistricts(userId, districtIds));
  const [value, setValue] = useState(officer.districts.map((d) => d.id));
  const tooMany = value.length > OFFICER_DISTRICTS_MAX ? `Choose at most ${OFFICER_DISTRICTS_MAX} districts` : undefined;

  const options: DistrictOption[] = useMemo(
    () =>
      (districts.data ?? []).map((d) => {
        const others = officers.filter((o) => o.id !== officer.id && o.districts.some((x) => x.id === d.id));
        const waiting = withoutOfficer.find((w) => w.id === d.id)?.waiting;
        const note = others.length ? `with ${others.map((o) => o.name).join(', ')}` : waiting ? `${plural(waiting, 'application')} waiting, no officer` : null;
        return { id: d.id, label: d.name, sub: d.code, note, disabled: others.length > 0 };
      }),
    [districts.data, officers, officer.id, withoutOfficer],
  );

  const submit = () => {
    if (tooMany) return;
    save.mutate({ userId: officer.id, districtIds: value }, { onSuccess: () => onSaved(`Districts of ${officer.name} saved`) });
  };

  return (
    <Modal closeLabel="Close" wide title={`Districts — ${officer.name}`} onClose={() => !save.isPending && onClose()}>
      <form
        noValidate
        aria-label={`Districts of ${officer.name}`}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <p className="muted">{officer.name} sees and decides the applications of the chosen districts, also those that already wait there.</p>
        {save.isError ? (
          <Callout tone="err" title="Not saved. ">
            {errorText(save.error)}
          </Callout>
        ) : null}
        <DistrictPicker
          id="officer-districts"
          label="Districts"
          options={options}
          saved={districts.data ? officer.districts.map((d) => ({ id: d.id, label: d.name })) : []}
          value={value}
          onChange={setValue}
          loading={districts.isPending}
          error={districts.isError ? errorText(districts.error) : null}
          onRetry={districts.refetch}
          fieldError={tooMany}
          disabled={save.isPending}
        />
        <div className="actions">
          <button type="button" className="btn ghost" onClick={onClose} disabled={save.isPending}>
            Cancel
          </button>
          <button type="submit" className="btn" disabled={save.isPending || !districts.data}>
            {save.isPending ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* A yes / no question (Sarthi's ConfirmModal). */
function Confirm({
  title,
  message,
  confirmLabel,
  danger,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  busy: boolean;
  error?: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal closeLabel="Close" alert title={title} onClose={() => !busy && onClose()}>
      {error ? <Callout tone="err">{error}</Callout> : null}
      <p>{message}</p>
      <div className="actions">
        <button type="button" className="btn ghost" onClick={onClose} disabled={busy} data-autofocus>
          Cancel
        </button>
        <button type="button" className={danger ? 'btn danger' : 'btn'} onClick={onConfirm} disabled={busy}>
          {busy ? 'Saving…' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

/*
 * Divisional Officer Mapping (Super Admin): which districts each Divisional Officer decides for. The officers are the users
 * whose role holds officer.division (the API says who); their accounts and roles are managed under Users and Roles. An
 * officer's status is their user account's (PATCH /manage/users/:id/status); removing the districts keeps the account.
 * Under it, the approval chain: which levels decide.
 */
export default function OfficersPage() {
  const { user: me } = useManage();
  const q = useOfficers();
  const setStatus = useWrite(({ id, isActive }: { id: string; isActive: boolean }) =>
    api(`/manage/users/${encodeURIComponent(id)}/status`, { method: 'PATCH', realm: 'manage', body: { is_active: isActive } }),
  );
  const unmap = useWrite(({ userId }: { userId: string }) => officerApi.setOfficerDistricts(userId, []));
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [flash, setFlash] = useState('');
  const close = () => setDialog(null);
  const done = (text: string) => {
    setFlash(text);
    close();
  };

  const switchStatus = (o: Officer) =>
    setStatus.mutate(
      { id: o.id, isActive: !o.isActive },
      {
        onSuccess: () => {
          done(`${o.name} ${o.isActive ? 'deactivated' : 'activated'}`);
          officerDataChanged();
        },
      },
    );

  return (
    <OfficerShell crumbs={[{ l: 'Divisional Officer Mapping' }]}>
      <PageHead
        title="Divisional Officer Mapping"
        sub="Each Divisional Officer sees and decides the IPP applications of their districts. Each district can be assigned to one officer."
      />
      <div aria-live="polite">{flash ? <Callout tone="ok">{flash}.</Callout> : null}</div>
      {q.isError ? (
        <LoadProblem error={q.error} what="the officers" onRetry={q.refetch} />
      ) : !q.data ? (
        <Loading what="officers" />
      ) : (
        <>
          {q.data.withoutOfficer.length ? (
            <Callout tone="warn" title="Districts with waiting applications and no officer">
              <ul className="oa-list" aria-label="Districts without an officer">
                {q.data.withoutOfficer.map((d) => (
                  <li key={d.id}>
                    {d.name}: {plural(d.waiting, 'application')} waiting
                  </li>
                ))}
              </ul>
            </Callout>
          ) : null}
          <div className="tbl-wrap">
            <table className="tbl" aria-label="Divisional Officers" aria-busy={q.isFetching || undefined}>
              <thead>
                <tr>
                  <th scope="col">Divisional Officer</th>
                  <th scope="col">Status</th>
                  <th scope="col">Districts</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {q.data.officers.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="center muted" style={{ padding: 28 }}>
                      No Divisional Officers yet. Give a user the Divisional Officer role under Users.
                    </td>
                  </tr>
                ) : (
                  q.data.officers.map((o) => (
                    <tr key={o.id}>
                      <td>
                        <b>{o.name}</b>
                        <div className="muted fs12">{o.email}</div>
                      </td>
                      <td>
                        <span className={`badge ${o.isActive ? 'active' : 'inactive'}`}>{o.isActive ? 'Active' : 'Inactive'}</span>
                      </td>
                      <td>{districtTags(o)}</td>
                      <td>
                        <div className="row-actions">
                          <button type="button" className="btn ghost sm" onClick={() => setDialog({ type: 'view', officer: o })}>
                            View
                            <ForWhom>{o.name}</ForWhom>
                          </button>
                          <button
                            type="button"
                            className="btn ghost sm"
                            onClick={() => {
                              setFlash('');
                              setDialog({ type: 'edit', officer: o });
                            }}
                          >
                            Edit
                            <ForWhom>{`the districts of ${o.name}`}</ForWhom>
                          </button>
                          {/* As in Users: your own account is not switched off from here. */}
                          {o.id !== me?.id ? (
                            <button
                              type="button"
                              className={o.isActive ? 'btn ghost sm' : 'btn sm'}
                              onClick={() => {
                                setFlash('');
                                setStatus.reset();
                                setDialog({ type: 'status', officer: o });
                              }}
                            >
                              {o.isActive ? 'Deactivate' : 'Activate'}
                              <ForWhom>{o.name}</ForWhom>
                            </button>
                          ) : null}
                          {o.districts.length ? (
                            <button
                              type="button"
                              className="btn danger sm"
                              onClick={() => {
                                setFlash('');
                                unmap.reset();
                                setDialog({ type: 'unmap', officer: o });
                              }}
                            >
                              Remove districts
                              <ForWhom>{`of ${o.name}`}</ForWhom>
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div className="mt16">
        <ApprovalChainCard />
      </div>

      {dialog?.type === 'view' ? (
        <DetailsDialog
          title={`Divisional Officer — ${dialog.officer.name}`}
          rows={[
            ['Name', dialog.officer.name],
            ['Email', dialog.officer.email],
            ['Role', 'Divisional Officer'],
            ['Status', dialog.officer.isActive ? 'Active: can sign in' : 'Inactive: cannot sign in'],
            ['Districts', districtTags(dialog.officer)],
          ]}
          onClose={close}
        />
      ) : null}
      {dialog?.type === 'edit' && q.data ? (
        <OfficerDistrictsDialog officer={dialog.officer} officers={q.data.officers} withoutOfficer={q.data.withoutOfficer} onClose={close} onSaved={done} />
      ) : null}
      {dialog?.type === 'status' ? (
        <Confirm
          title={dialog.officer.isActive ? 'Deactivate officer' : 'Activate officer'}
          danger={dialog.officer.isActive}
          busy={setStatus.isPending}
          error={setStatus.isError ? errorText(setStatus.error) : undefined}
          confirmLabel={dialog.officer.isActive ? 'Deactivate' : 'Activate'}
          message={
            dialog.officer.isActive
              ? `Deactivate ${dialog.officer.name} (${dialog.officer.email})? A deactivated officer cannot sign in or decide on forms. The districts stay mapped: where no other active officer has the district, its forms wait until this account is activated again or another officer is mapped.`
              : `Activate ${dialog.officer.name} (${dialog.officer.email})? The officer can sign in again and decide the forms of their districts.`
          }
          onClose={close}
          onConfirm={() => switchStatus(dialog.officer)}
        />
      ) : null}
      {dialog?.type === 'unmap' ? (
        <Confirm
          title="Remove districts"
          danger
          busy={unmap.isPending}
          error={unmap.isError ? errorText(unmap.error) : undefined}
          confirmLabel="Remove districts"
          message={`Remove every district (${dialog.officer.districts.map((d) => d.name).join(', ')}) from ${dialog.officer.name}? The user account stays; only the district mapping is removed. Forms waiting at the Divisional Officer stage for these districts will wait until another officer is mapped to them.`}
          onClose={close}
          onConfirm={() => unmap.mutate({ userId: dialog.officer.id }, { onSuccess: () => done(`Districts of ${dialog.officer.name} removed`) })}
        />
      ) : null}
    </OfficerShell>
  );
}
