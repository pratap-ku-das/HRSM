import React, { useCallback, useEffect, useState } from 'react';
import { Coffee, FileClock, Info, RefreshCw } from 'lucide-react';
import { api } from '../../services/api';
import type { AttendanceRequestItem } from '../../types';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';

export const MyAttendanceRequestsPage: React.FC = () => {
  const toast = useToast();
  const { currentUser } = useAuth();
  const [items, setItems] = useState<AttendanceRequestItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [unlinkedEmployee, setUnlinkedEmployee] = useState(false);
  const [form, setForm] = useState({
    type: 'REGULARIZATION' as AttendanceRequestItem['type'],
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    reason: '',
  });

  const load = useCallback(async () => {
    setBusy(true);
    setUnlinkedEmployee(false);
    try {
      setItems(await api.getAttendanceRequests());
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unknown error';
      if (msg.toLowerCase().includes('employee profile is linked')) {
        setUnlinkedEmployee(true);
      } else {
        toast.error('Requests could not be loaded', msg);
      }
    } finally {
      setBusy(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.createAttendanceRequest(form);
      setForm({ ...form, reason: '' });
      toast.success('Attendance request submitted');
      await load();
    } catch (error) {
      toast.error('Submission failed', error instanceof Error ? error.message : 'Unknown error');
    } finally {
      setBusy(false);
    }
  };

  const breakAction = async (kind: 'start' | 'end') => {
    try {
      kind === 'start' ? await api.startBreak() : await api.endBreak();
      toast.success(kind === 'start' ? 'Break started' : 'Break ended');
    } catch (e) {
      toast.error('Break action failed', e instanceof Error ? e.message : 'Unknown error');
    }
  };

  return (
    <div className="neo-page neo-attendance-requests space-y-5">
      <div className="flex justify-between items-center border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-2xl font-bold flex gap-2">
            <FileClock className="text-brand-400" />
            Attendance Requests
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Regularization, work from home, on-duty, travel, overtime, and break tracking.
          </p>
        </div>
        <button onClick={() => void load()} className="p-2 border border-slate-700 rounded-xl">
          <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {(unlinkedEmployee || !currentUser?.employeeId) && !busy ? (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-100">
          <div className="flex items-start gap-3">
            <Info className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <strong className="block font-semibold text-amber-200">No employee profile linked to this account</strong>
              <p className="mt-1 text-xs text-amber-200/80">
                To submit attendance regularization, WFH, or break requests for yourself, link an employee profile to {currentUser?.email} in the Employees directory.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid lg:grid-cols-[360px_1fr] gap-5">
          <div className="space-y-4">
            <form onSubmit={submit} className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
              <h2 className="font-bold">New request</h2>
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value as AttendanceRequestItem['type'] })}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5"
              >
                {['REGULARIZATION', 'WFH', 'ON_DUTY', 'BUSINESS_TRAVEL', 'OVERTIME'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={form.startDate}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                  className="bg-slate-950 border border-slate-700 rounded-xl p-2"
                />
                <input
                  type="date"
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                  className="bg-slate-950 border border-slate-700 rounded-xl p-2"
                />
              </div>
              <textarea
                required
                minLength={3}
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                placeholder="Reason"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5"
              />
              <button disabled={busy} className="w-full bg-brand-500 p-2.5 rounded-xl font-bold">
                Submit request
              </button>
            </form>
            <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800">
              <h2 className="font-bold flex gap-2 mb-3">
                <Coffee className="w-4 h-4" />
                Break timer
              </h2>
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => void breakAction('start')} className="p-2 rounded-xl bg-indigo-500/20 text-indigo-300">
                  Start
                </button>
                <button onClick={() => void breakAction('end')} className="p-2 rounded-xl bg-emerald-500/20 text-emerald-300">
                  End
                </button>
              </div>
            </div>
          </div>
          <div className="space-y-3">
            {items.map((x) => (
              <article key={x.id} className="p-5 rounded-2xl bg-slate-900 border border-slate-800 flex justify-between gap-4">
                <div>
                  <span className="text-[10px] text-brand-300">{x.type.replaceAll('_', ' ')}</span>
                  <p className="font-semibold mt-1">{x.reason}</p>
                  <p className="text-xs text-slate-500 mt-1">
                    {x.startDate.slice(0, 10)} to {x.endDate.slice(0, 10)}
                  </p>
                </div>
                <span className="text-[10px] font-bold h-fit bg-slate-800 px-2 py-1 rounded-lg">{x.status}</span>
              </article>
            ))}
            {!items.length && (
              <div className="p-12 text-center text-slate-500 bg-slate-900 border border-slate-800 rounded-2xl">
                No attendance requests yet.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
