import { House, Package, ShoppingBag } from 'lucide-react';
import { money } from '../api.ts';
import { AppHeader, Body, ConfirmButton } from './common.tsx';
import { usePhone, useView } from './context.tsx';

type Property = { id: string; name: string; description: string; location: string; price: number; owner: string | null; mine: boolean; sellPrice: number };

export function Homes() {
  const { run } = usePhone();
  const { data, error } = useView<{ properties: Property[]; bank: number }>('properties');
  return (
    <>
      <AppHeader title="Homes" subtitle={data ? `Bank ${money(data.bank)}` : undefined} />
      <Body loading={!data} error={error}>
        {data?.properties.map((p) => (
          <article key={p.id} className={`p-card p-item ${p.mine ? 'highlight' : ''}`}>
            <header><span className="p-circle"><House size={16} /></span><span className="p-row-text"><strong>{p.name}</strong><small>{p.location}</small></span><strong>{money(p.price)}</strong></header>
            <p>{p.description}</p>
            {p.mine ? (
              <div className="p-inline spread"><small className="p-in">You own this</small><ConfirmButton onConfirm={() => run('property.sell', { propertyId: p.id }, `Sold for ${money(p.sellPrice)}`)} confirmLabel={`Sell for ${money(p.sellPrice)}?`}>Sell</ConfirmButton></div>
            ) : p.owner ? (
              <small className="p-muted">Owned by {p.owner}</small>
            ) : (
              <ConfirmButton className="p-btn primary" onConfirm={() => run('property.buy', { propertyId: p.id }, `You bought ${p.name}`)} confirmLabel={`Pay ${money(p.price)}?`}>Buy</ConfirmButton>
            )}
          </article>
        ))}
      </Body>
    </>
  );
}

type Item = { id: string; name: string; description: string; price: number; material: string; quantity: number };

export function Shop() {
  const { run } = usePhone();
  const { data, error } = useView<{ items: Item[]; bank: number }>('shop');
  return (
    <>
      <AppHeader title="Shop" subtitle={data ? `Bank ${money(data.bank)}` : undefined} />
      <Body loading={!data} error={error}>
        <div className="p-note"><Package size={14} /> Items are delivered to your inventory when you are in game.</div>
        {data?.items.map((item) => (
          <article key={item.id} className="p-card p-item">
            <header><span className="p-circle"><ShoppingBag size={16} /></span><span className="p-row-text"><strong>{item.name}{item.quantity > 1 ? ` ×${item.quantity}` : ''}</strong><small>{item.description}</small></span></header>
            <ConfirmButton className="p-btn primary" onConfirm={() => run('shop.buy', { itemId: item.id }, `Ordered ${item.name}`)} confirmLabel={`Pay ${money(item.price)}?`}>Buy · {money(item.price)}</ConfirmButton>
          </article>
        ))}
      </Body>
    </>
  );
}
