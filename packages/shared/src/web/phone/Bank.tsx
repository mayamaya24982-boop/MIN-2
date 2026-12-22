import { ArrowDownLeft, ArrowUpRight, Banknote, Landmark } from 'lucide-react';
import { useState } from 'react';
import { money, timeAgo } from '../api.ts';
import { AppHeader, Body, Empty, Row, Tabs } from './common.tsx';
import { usePhone, useView } from './context.tsx';

type BankData = {
  cash: number; bank: number; characterId: string; maxTransfer: number; contacts: { id: string; name: string }[];
  history: { id: string; kind: string; amount: number; memo: string; created_at: number; from_character_id: string | null; to_character_id: string | null; from_name: string | null; to_name: string | null }[];
};
const KIND: Record<string, string> = {
  transfer: 'Transfer', cash_payment: 'Cash payment', salary: 'Salary', deposit: 'Cash deposit', withdraw: 'Cash withdrawal', shop: 'Shop',
  property_purchase: 'Property purchase', property_sale: 'Property sale', mission: 'Mission reward', admin_credit: 'Staff adjustment',
  admin_debit: 'Staff adjustment', org_creation: 'Organization fee', org_deposit: 'Treasury deposit', org_withdraw: 'Treasury withdrawal', org_disband: 'Treasury refund',
};

export function Bank({ params }: { params: Record<string, string> }) {
  const { run } = usePhone();
  const { data, error } = useView<BankData>('bank');
  const [tab, setTab] = useState<'history' | 'send' | 'cash'>(params.tab === 'send' ? 'send' : 'history');
  const [to, setTo] = useState(params.to ?? '');
  const [name, setName] = useState(params.name ?? '');
  const [amount, setAmount] = useState('');
  const [memo, setMemo] = useState('');
  const [key, setKey] = useState(() => crypto.randomUUID());
  const value = Number(amount);
  const valid = Number.isInteger(value) && value > 0;

  const send = async () => {
    const body = { ...(to ? { characterId: to } : { name }), amount: value, memo: memo || undefined, idempotencyKey: key };
    if (await run('bank.transfer', body, `Sent ${money(value)}`)) {
      setAmount(''); setMemo(''); setKey(crypto.randomUUID()); setTab('history');
    }
  };
  const cash = async (action: 'bank.deposit' | 'bank.withdraw') => {
    if (await run(action, { amount: value }, action === 'bank.deposit' ? `Deposited ${money(value)}` : `Withdrew ${money(value)}`)) setAmount('');
  };

  return (
    <>
      <AppHeader title="Bank" />
      <Body loading={!data} error={error}>
        {data && (
          <>
            <div className="p-balances">
              <div className="p-card balance primary"><Landmark size={18} /><small>Bank balance</small><strong data-testid="bank-balance">{money(data.bank)}</strong></div>
              <div className="p-card balance"><Banknote size={18} /><small>Cash in pocket</small><strong>{money(data.cash)}</strong></div>
            </div>
            <Tabs tabs={[['history', 'History'], ['send', 'Send'], ['cash', 'ATM']]} value={tab} onChange={setTab} />
            {tab === 'send' && (
              <form className="p-form" onSubmit={(e) => { e.preventDefault(); if (valid && (to || name.trim())) void send(); }}>
                <label>To
                  <select value={to} onChange={(e) => { setTo(e.target.value); setName(''); }}>
                    <option value="">Type a name…</option>
                    {params.to && !data.contacts.some((c) => c.id === params.to) && <option value={params.to}>{params.name}</option>}
                    {data.contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
                {!to && <label>Name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Character name" /></label>}
                <label>Amount<input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} placeholder="0" /></label>
                <label>Memo<input value={memo} onChange={(e) => setMemo(e.target.value)} maxLength={80} placeholder="Optional" /></label>
                <button type="submit" className="p-btn primary" disabled={!valid || (!to && !name.trim())}>Send {valid ? money(value) : ''}</button>
                <small>Maximum {money(data.maxTransfer)} per transfer.</small>
              </form>
            )}
            {tab === 'cash' && (
              <div className="p-form">
                <label>Amount<input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} placeholder="0" /></label>
                <div className="p-inline">
                  <button type="button" className="p-btn" disabled={!valid} onClick={() => void cash('bank.deposit')}>Deposit cash</button>
                  <button type="button" className="p-btn" disabled={!valid} onClick={() => void cash('bank.withdraw')}>Withdraw cash</button>
                </div>
              </div>
            )}
            {tab === 'history' && (
              <div className="p-list">
                {data.history.length === 0 && <Empty>No transactions yet.</Empty>}
                {data.history.map((t) => {
                  const incoming = t.to_character_id === data.characterId && !['withdraw', 'deposit'].includes(t.kind);
                  const other = incoming ? t.from_name : t.to_name;
                  const neutral = t.kind === 'deposit' || t.kind === 'withdraw';
                  return (
                    <Row
                      key={t.id}
                      icon={<span className={`p-circle ${incoming ? 'in' : 'out'}`}>{incoming ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}</span>}
                      title={other && !neutral ? other : KIND[t.kind] ?? t.kind}
                      subtitle={`${KIND[t.kind] ?? t.kind}${t.memo ? ` · ${t.memo}` : ''} · ${timeAgo(t.created_at)}`}
                      right={<strong className={neutral ? '' : incoming ? 'p-in' : 'p-out'}>{neutral ? '' : incoming ? '+' : '−'}{money(t.amount)}</strong>}
                    />
                  );
                })}
              </div>
            )}
          </>
        )}
      </Body>
    </>
  );
}
