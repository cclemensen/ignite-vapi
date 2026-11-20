import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Client context: what the client bought from the agency and how it is
 * performing. Backed by JSON fixtures for the prototype.
 *
 * TODO(production): replace the fixture lookups with the real sources —
 * purchased services from the CRM / billing system, performance from the
 * reporting warehouse (or Google Ads / Meta / LSA APIs). Keep the return
 * shapes so the tool and prompt don't change.
 */

export type ServiceKey = 'paid_media' | 'seo' | 'local_seo' | 'earned_media';

export interface ClientService {
  key: ServiceKey;
  name: string;
  status: string;
  since: string;
  monthlyBudget?: number;
  monthlyRetainer?: number;
  channels?: string[];
}

interface WeekRow {
  weekStart: string;
  weekEnd: string;
  spend: number;
  leads: number;
  qualified: number;
  booked: number;
  revenue: number;
}

interface ClientFixture {
  sampleData: boolean;
  accountIds: string[];
  company: string;
  industry: string;
  clientSince: string;
  accountManager: { name: string; email: string };
  dataAsOf: string;
  services: ClientService[];
  notPurchased: string[];
  targets: Record<string, number>;
  paidMedia: {
    weekly: WeekRow[];
    channelsByPeriod: Record<'prior' | 'current', Array<{ channel: string; spend: number; leads: number; booked: number }>>;
  };
  seo: { monthly: Array<Record<string, number | string>>; target: Record<string, number> };
  insights: string[];
}

const fixturesDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'clients');

let byAccount: Map<string, ClientFixture> | undefined;

function load(): Map<string, ClientFixture> {
  if (byAccount) return byAccount;
  byAccount = new Map();
  let files: string[] = [];
  try {
    files = readdirSync(fixturesDir).filter((f) => f.endsWith('.json'));
  } catch {
    return byAccount;
  }
  for (const file of files) {
    const fixture = JSON.parse(readFileSync(join(fixturesDir, file), 'utf8')) as ClientFixture;
    for (const id of fixture.accountIds) byAccount.set(id, fixture);
  }
  return byAccount;
}

export interface ClientProfile {
  found: boolean;
  sampleData?: boolean;
  company?: string;
  industry?: string;
  clientSince?: string;
  accountManager?: { name: string; email: string };
  services?: ClientService[];
  notPurchased?: string[];
}

export function getClientProfile(accountId: string | undefined): ClientProfile {
  const fixture = accountId ? load().get(accountId) : undefined;
  if (!fixture) return { found: false };
  return {
    found: true,
    sampleData: fixture.sampleData,
    company: fixture.company,
    industry: fixture.industry,
    clientSince: fixture.clientSince,
    accountManager: fixture.accountManager,
    services: fixture.services,
    notPurchased: fixture.notPurchased,
  };
}

/** One-line summary for prompt variables, e.g. "Paid Media (Google Search, …); SEO; Local SEO". */
export function summarizeServices(profile: ClientProfile): string {
  if (!profile.found || !profile.services?.length) return '';
  return profile.services
    .filter((s) => s.status === 'active')
    .map((s) => (s.channels?.length ? `${s.name} (${s.channels.join(', ')})` : s.name))
    .join('; ');
}

const sum = (rows: WeekRow[], key: keyof Omit<WeekRow, 'weekStart' | 'weekEnd'>) =>
  rows.reduce((total, row) => total + row[key], 0);

function rollup(rows: WeekRow[]) {
  const spend = sum(rows, 'spend');
  const leads = sum(rows, 'leads');
  const qualified = sum(rows, 'qualified');
  const booked = sum(rows, 'booked');
  const revenue = sum(rows, 'revenue');
  return {
    start: rows[0]?.weekStart,
    end: rows.at(-1)?.weekEnd,
    spend,
    leads,
    qualifiedLeads: qualified,
    bookedAppointments: booked,
    attributedRevenue: revenue,
    costPerLead: leads ? Math.round(spend / leads) : null,
    costPerBookedAppointment: booked ? Math.round(spend / booked) : null,
    qualifyRate: leads ? Math.round((qualified / leads) * 100) / 100 : null,
    bookRate: leads ? Math.round((booked / leads) * 100) / 100 : null,
    roas: spend ? Math.round((revenue / spend) * 100) / 100 : null,
  };
}

const pctChange = (current: number | null, prior: number | null) =>
  current === null || prior === null || prior === 0 ? null : Math.round(((current - prior) / prior) * 1000) / 10;

export interface PerformanceResult {
  found: boolean;
  error?: string;
  [key: string]: unknown;
}

export function getPerformance(accountId: string | undefined, service: ServiceKey, weeks: number): PerformanceResult {
  const fixture = accountId ? load().get(accountId) : undefined;
  if (!fixture) return { found: false, error: 'No client account is linked to this user.' };

  const purchased = fixture.services.find((s) => s.key === service && s.status === 'active');
  if (!purchased) {
    return {
      found: false,
      error: `The client has not purchased ${service.replace('_', ' ')}.`,
      purchasedServices: fixture.services.map((s) => s.name),
    };
  }

  const base = { found: true, sampleData: fixture.sampleData, company: fixture.company, dataAsOf: fixture.dataAsOf, service: purchased.name };

  if (service === 'paid_media') {
    const all = fixture.paidMedia.weekly;
    const n = Math.min(Math.max(weeks, 1), Math.floor(all.length / 2));
    const current = all.slice(-n);
    const prior = all.slice(-2 * n, -n);
    const c = rollup(current);
    const p = rollup(prior);
    return {
      ...base,
      weeksRequested: weeks,
      weeksReturned: n,
      currentPeriod: c,
      priorPeriod: p,
      changeVsPriorPct: {
        spend: pctChange(c.spend, p.spend),
        leads: pctChange(c.leads, p.leads),
        bookedAppointments: pctChange(c.bookedAppointments, p.bookedAppointments),
        costPerLead: pctChange(c.costPerLead, p.costPerLead),
        costPerBookedAppointment: pctChange(c.costPerBookedAppointment, p.costPerBookedAppointment),
        roas: pctChange(c.roas, p.roas),
      },
      weekly: current.map((row) => ({ ...row, bookRate: row.leads ? Math.round((row.booked / row.leads) * 100) / 100 : null })),
      ...(n === 4 ? { channels: fixture.paidMedia.channelsByPeriod.current } : {}),
      targets: fixture.targets,
      insights: fixture.insights,
    };
  }

  if (service === 'seo' || service === 'local_seo') {
    return { ...base, note: 'Organic metrics are reported monthly.', monthly: fixture.seo.monthly, target: fixture.seo.target };
  }

  return { ...base, note: `${purchased.name} is reported qualitatively by the account team; no metrics feed is connected.` };
}
