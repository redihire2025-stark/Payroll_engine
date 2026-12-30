import { supabase } from '@/shared/lib/supabaseClient';
import { LWF_DEFAULT, type LwfConfig } from './rules/lwf';

async function findRow(companyId: string) {
  const { data, error } = await supabase.from('payroll_rule_sets').select('id, config').eq('company_id', companyId).eq('rule_key', 'lwf').limit(1).maybeSingle();
  if (error) throw error;
  return data;
}

export async function getLwfConfig(companyId: string): Promise<LwfConfig> {
  return { ...LWF_DEFAULT, ...((await findRow(companyId))?.config as Partial<LwfConfig> | undefined) };
}

export async function saveLwfConfig(companyId: string, config: LwfConfig): Promise<void> {
  const row = await findRow(companyId);
  const { data, error } = await (row
    ? supabase.from('payroll_rule_sets').update({ config }).eq('id', row.id).select('id')
    : supabase.from('payroll_rule_sets').insert({ company_id: companyId, rule_key: 'lwf', version: '1', effective_from: '2000-01-01', config }).select('id'));
  if (error) throw error;
  if (!data?.length) throw new Error('You do not have permission to change this setting.');
}
