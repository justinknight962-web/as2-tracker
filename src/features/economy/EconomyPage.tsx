import { useMemo, useState } from 'react';
import { Coins, Eye, EyeOff, Hammer, Plus, Trash2, Upload } from 'lucide-react';
import { PageHeader, Button, Card, CardTitle, Field, Input, NumberInput, Select, EmptyState, IconButton, Stat, SourceBadge, Tabs, TabsList, TabsTrigger, TabsContent, Notice } from '@/components/ui';
import { ChartCard, LineSeriesChart } from '@/components/charts';
import { useActiveCharacter, useList, useRemove, useSave } from '@/hooks/data';
import { api } from '@/services/api';
import { pickOpen } from '@/services/files';
import { confirmAction, reportError, toast } from '@/stores/ui';
import { sections } from '@/localisation/en';
import { dateTime, kina, num, pct, fromLocalInput, toLocalInput } from '@/utils/format';
import { craftingProfit, ledger } from '@/utils/calc';
import { cn } from '@/utils/cn';

export default function EconomyPage() {
  return (
    <div>
      <PageHeader title={sections.economy.label} description="Prices you record yourself or import from CSV, your trades, and quick crafting checks. No market data is fetched from the game." />
      <Tabs defaultValue="prices">
        <TabsList>
          <TabsTrigger value="prices">Prices</TabsTrigger>
          <TabsTrigger value="ledger">Trades</TabsTrigger>
          <TabsTrigger value="crafting">Crafting check</TabsTrigger>
        </TabsList>
        <TabsContent value="prices"><Prices /></TabsContent>
        <TabsContent value="ledger"><Ledger /></TabsContent>
        <TabsContent value="crafting"><Crafting /></TabsContent>
      </Tabs>
    </div>
  );
}

function Prices() {
  const { data: items } = useList('marketItems');
  const { data: prices } = useList('marketPrices', { limit: 20000 });
  const saveItem = useSave('marketItems');
  const removeItem = useRemove('marketItems');
  const savePrice = useSave('marketPrices');
  const removePrice = useRemove('marketPrices');
  const [selected, setSelected] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [price, setPrice] = useState<number | null>(null);
  const [at, setAt] = useState('');
  const sel = (items ?? []).find((i) => i.id === selected) ?? (items ?? [])[0] ?? null;
  const history = useMemo(() => (prices ?? []).filter((p) => p.itemId === sel?.id).sort((a, b) => a.recordedAt.localeCompare(b.recordedAt)), [prices, sel?.id]);
  const latest = (id: number) => (prices ?? []).filter((p) => p.itemId === id).sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))[0];

  async function importCsv() {
    try {
      const path = await pickOpen('Import prices (CSV: item, price, recorded_at, notes)', [{ name: 'CSV', extensions: ['csv'] }]);
      if (!path) return;
      const r = await api.marketImportCsv(path);
      toast({ tone: r.errors.length ? 'warning' : 'success', title: `Imported ${r.imported} prices`, body: r.errors.length ? `${r.errors.length} rows skipped: ${r.errors.slice(0, 3).join('; ')}` : undefined });
    } catch (e) {
      reportError(e, 'Import failed');
    }
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
      <Card>
        <CardTitle action={<Button size="sm" onClick={importCsv}><Upload /> CSV</Button>}>Items</CardTitle>
        <form className="mb-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (!name.trim()) return; saveItem.mutate({ name: name.trim(), category: '', watch: true, quantityHeld: 0, feePercent: 0, notes: '', source: 'manual' }); setName(''); }}>
          <Input aria-label="New item name" placeholder="Add an item" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" disabled={!name.trim()}><Plus /></Button>
        </form>
        {!items?.length ? <p className="text-sm text-muted">No items yet.</p> : (
          <ul className="max-h-[480px] overflow-y-auto">
            {items.map((i) => {
              const l = latest(i.id!);
              return (
                <li key={i.id}>
                  <button onClick={() => setSelected(i.id!)} aria-pressed={sel?.id === i.id} className={cn('flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-hover', sel?.id === i.id && 'bg-accent/10')}>
                    {i.watch ? <Eye className="size-3.5 text-accent" aria-label="Watched" /> : <span className="size-3.5" />}
                    <span className="flex-1 truncate">{i.name}</span>
                    <span className="tabular text-xs text-muted">{l ? num(l.price) : '–'}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      {sel ? (
        <div className="space-y-4">
          <Card>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-semibold">{sel.name}</h2>
              <SourceBadge source={sel.source} />
              <div className="ml-auto flex items-center gap-1">
                <IconButton label={sel.watch ? 'Stop watching' : 'Watch on dashboard'} icon={sel.watch ? EyeOff : Eye} onClick={() => saveItem.mutate({ ...sel, watch: !sel.watch })} />
                <IconButton label="Delete item" icon={Trash2} onClick={async () => { if (await confirmAction({ title: `Delete ${sel.name}?`, body: 'Its price history is deleted too.', danger: true, confirmLabel: 'Delete' })) { removeItem.mutate(sel.id!); setSelected(null); } }} />
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label="Latest" value={history.length ? num(history.at(-1)!.price) : '–'} sub={history.length ? dateTime(history.at(-1)!.recordedAt) : undefined} />
              <Stat label="Lowest seen" value={history.length ? num(Math.min(...history.map((h) => h.price))) : '–'} />
              <Stat label="Highest seen" value={history.length ? num(Math.max(...history.map((h) => h.price))) : '–'} />
              <Stat label="Held" value={num(sel.quantityHeld)} sub={history.length ? `worth about ${kina(sel.quantityHeld * history.at(-1)!.price)}` : undefined} />
            </div>
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <Field label="Price (Kina)" className="w-36">{(id) => <NumberInput id={id} allowEmpty value={price} min={0} onChange={setPrice} />}</Field>
              <Field label="Seen at" className="w-52" hint="Empty = now.">{(id) => <Input id={id} type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />}</Field>
              <Button variant="primary" disabled={price == null} onClick={() => { savePrice.mutate({ itemId: sel.id!, price: price!, recordedAt: fromLocalInput(at) ?? new Date().toISOString(), notes: '', source: 'manual' }); setPrice(null); setAt(''); }}><Plus /> Record price</Button>
              <Field label="Held" className="w-24">{(id) => <NumberInput id={id} value={sel.quantityHeld} min={0} onChange={(v) => saveItem.mutate({ ...sel, quantityHeld: Math.max(0, v ?? 0) })} />}</Field>
              <Field label="Sale fee %" className="w-24">{(id) => <NumberInput id={id} value={sel.feePercent} min={0} max={100} step={0.5} onChange={(v) => saveItem.mutate({ ...sel, feePercent: Math.min(100, Math.max(0, v ?? 0)) })} />}</Field>
            </div>
          </Card>
          <ChartCard title="Price history" empty={history.length < 2} table={{ columns: ['Seen', 'Price'], rows: history.map((h) => [dateTime(h.recordedAt), h.price]) }}>
            <LineSeriesChart data={history.map((h) => ({ t: Date.parse(h.recordedAt), price: h.price }))} x="t" series={[{ key: 'price', label: 'Price' }]} xFormat={(v) => dateTime(v, { dateOnly: true })} />
          </ChartCard>
          <Card className="max-h-64 overflow-y-auto">
            <ul className="text-sm">
              {[...history].reverse().map((h) => <li key={h.id} className="flex items-center justify-between border-b border-line/50 py-1"><span className="tabular">{kina(h.price)}</span><span className="flex items-center gap-2 text-xs text-muted">{dateTime(h.recordedAt)} <SourceBadge source={h.source} /><IconButton label="Delete price" icon={Trash2} onClick={() => removePrice.mutate(h.id!)} /></span></li>)}
            </ul>
          </Card>
        </div>
      ) : <EmptyState icon={Coins} title="Add an item to track its price" />}
    </div>
  );
}

function Ledger() {
  const { id: charId } = useActiveCharacter();
  const { data: txs } = useList('transactions', { limit: 20000 });
  const save = useSave('transactions');
  const remove = useRemove('transactions');
  const [f, setF] = useState({ kind: 'sell', itemName: '', quantity: 1 as number | null, unitPrice: null as number | null, fee: 0 as number | null, at: toLocalInput(new Date().toISOString()) });
  const t = ledger(txs ?? []);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        {([['Sales', t.sales], ['Purchases', t.purchases], ['Fees', t.fees], ['Other income', t.income], ['Other costs', t.expenses], ['Net', t.net]] as const).map(([k, v]) => <Card key={k}><Stat label={k} value={num(v)} /></Card>)}
      </div>
      <p className="text-xs text-muted">Net = sales − purchases − fees + other income − other costs. Margin on trading: {pct(t.margin, 1)}.</p>
      <Card>
        <CardTitle>Add a trade</CardTitle>
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (!f.itemName.trim() || f.unitPrice == null) return; save.mutate({ characterId: charId, itemId: null, kind: f.kind, itemName: f.itemName.trim(), quantity: Math.max(1, f.quantity ?? 1), unitPrice: Math.max(0, f.unitPrice), fee: Math.max(0, f.fee ?? 0), occurredAt: fromLocalInput(f.at) ?? new Date().toISOString(), notes: '', source: 'manual' }); setF({ ...f, itemName: '', unitPrice: null, fee: 0 }); }}>
          <Field label="Type" className="w-32">{(id) => <Select id={id} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} options={[{ value: 'sell', label: 'Sell' }, { value: 'buy', label: 'Buy' }, { value: 'income', label: 'Other income' }, { value: 'expense', label: 'Other cost' }]} />}</Field>
          <Field label="What" className="w-48">{(id) => <Input id={id} value={f.itemName} maxLength={120} onChange={(e) => setF({ ...f, itemName: e.target.value })} />}</Field>
          <Field label="Qty" className="w-20">{(id) => <NumberInput id={id} allowEmpty value={f.quantity} min={1} onChange={(v) => setF({ ...f, quantity: v })} />}</Field>
          <Field label="Price each" className="w-32">{(id) => <NumberInput id={id} allowEmpty value={f.unitPrice} min={0} onChange={(v) => setF({ ...f, unitPrice: v })} />}</Field>
          <Field label="Fee" className="w-24">{(id) => <NumberInput id={id} allowEmpty value={f.fee} min={0} onChange={(v) => setF({ ...f, fee: v })} />}</Field>
          <Field label="When" className="w-52">{(id) => <Input id={id} type="datetime-local" value={f.at} onChange={(e) => setF({ ...f, at: e.target.value })} />}</Field>
          <Button type="submit" variant="primary" disabled={!f.itemName.trim() || f.unitPrice == null}><Plus /> Add</Button>
        </form>
      </Card>
      {!txs?.length ? <EmptyState icon={Coins} title="No trades yet" /> : (
        <Card className="max-h-[420px] overflow-auto p-0">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-card text-left text-xs text-muted"><tr><th className="px-4 py-2">When</th><th className="px-4 py-2">Type</th><th className="px-4 py-2">What</th><th className="px-4 py-2 text-right">Qty × price</th><th className="px-4 py-2 text-right">Fee</th><th className="px-4 py-2 text-right">Total</th><th /></tr></thead>
            <tbody className="tabular">
              {txs.map((x) => {
                const gross = x.quantity * x.unitPrice;
                const sign = x.kind === 'sell' || x.kind === 'income' ? 1 : -1;
                return (
                  <tr key={x.id} className="border-t border-line/60">
                    <td className="px-4 py-1.5 text-muted">{dateTime(x.occurredAt)}</td><td className="px-4 py-1.5">{x.kind}</td><td className="px-4 py-1.5">{x.itemName}</td>
                    <td className="px-4 py-1.5 text-right">{num(x.quantity)} × {num(x.unitPrice)}</td><td className="px-4 py-1.5 text-right">{num(x.fee)}</td>
                    <td className={cn('px-4 py-1.5 text-right', sign > 0 ? 'text-success' : 'text-danger')}>{sign > 0 ? '+' : '−'}{num(gross)}</td>
                    <td className="px-2"><IconButton label="Delete trade" icon={Trash2} onClick={() => remove.mutate(x.id!)} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

function Crafting() {
  const [out, setOut] = useState({ qty: 1 as number | null, price: null as number | null, fee: 0 as number | null });
  const [mats, setMats] = useState<{ name: string; qty: number | null; price: number | null }[]>([{ name: '', qty: 1, price: null }]);
  const r = craftingProfit(out.qty ?? 0, out.price ?? 0, out.fee ?? 0, mats.map((m) => ({ qty: m.qty ?? 0, price: m.price ?? 0 })));
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card>
        <CardTitle><span className="inline-flex items-center gap-1.5"><Hammer className="size-4" /> Is it worth crafting?</span></CardTitle>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Output qty">{(id) => <NumberInput id={id} allowEmpty value={out.qty} min={0} onChange={(v) => setOut({ ...out, qty: v })} />}</Field>
          <Field label="Sells for (each)">{(id) => <NumberInput id={id} allowEmpty value={out.price} min={0} onChange={(v) => setOut({ ...out, price: v })} />}</Field>
          <Field label="Sale fee %">{(id) => <NumberInput id={id} allowEmpty value={out.fee} min={0} max={100} onChange={(v) => setOut({ ...out, fee: v })} />}</Field>
        </div>
        <p className="mt-3 text-xs font-medium text-muted">Materials</p>
        <ul className="mt-1 space-y-1">
          {mats.map((m, i) => (
            <li key={i} className="flex items-end gap-2">
              <Input aria-label={`Material ${i + 1} name`} placeholder="Material" value={m.name} onChange={(e) => setMats(mats.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
              <NumberInput aria-label={`Material ${i + 1} quantity`} className="w-20" allowEmpty value={m.qty} min={0} onChange={(v) => setMats(mats.map((x, j) => (j === i ? { ...x, qty: v } : x)))} />
              <NumberInput aria-label={`Material ${i + 1} price each`} className="w-28" allowEmpty value={m.price} min={0} placeholder="price" onChange={(v) => setMats(mats.map((x, j) => (j === i ? { ...x, price: v } : x)))} />
              <IconButton label="Remove material" icon={Trash2} disabled={mats.length === 1} onClick={() => setMats(mats.filter((_, j) => j !== i))} />
            </li>
          ))}
        </ul>
        <Button size="sm" className="mt-2" onClick={() => setMats([...mats, { name: '', qty: 1, price: null }])}><Plus /> Material</Button>
      </Card>
      <Card>
        <CardTitle>Result</CardTitle>
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Revenue" value={num(r.revenue)} />
          <Stat label="Sale fee" value={num(r.fee)} />
          <Stat label="Materials" value={num(r.cost)} />
          <Stat label="Profit" value={<span className={r.profit >= 0 ? 'text-success' : 'text-danger'}>{num(r.profit)}</span>} sub={`margin ${pct(r.margin, 1)}`} />
        </div>
        <Notice className="mt-3" title="Only your numbers">Profit = output × price − fee − materials. Success chances and procs are not modelled because no verified figures exist.</Notice>
      </Card>
    </div>
  );
}
