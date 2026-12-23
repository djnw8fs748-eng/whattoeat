/* Everything needed for the planned week, grouped by supermarket aisle. */
import { useMemo, useState } from 'react';
import Button from '@atlaskit/button/new';
import Checkbox from '@atlaskit/checkbox';
import Heading from '@atlaskit/heading';
import CopyIcon from '@atlaskit/icon/core/copy';
import { buildShoppingList } from '../lib/shopping';
import type { Plan, Recipe } from '../types';

async function copyText(text: string) {
  if (navigator.clipboard) return navigator.clipboard.writeText(text);
  // Browsers only offer navigator.clipboard on https:// or localhost, and this
  // site usually runs on plain http://, so copy from a temporary text box instead.
  const focused = document.activeElement as HTMLElement | null;
  const box = document.createElement('textarea');
  box.value = text;
  box.style.position = 'fixed'; // stops the page scrolling to it
  document.body.append(box);
  box.select();
  const ok = document.execCommand('copy');
  box.remove();
  focused?.focus();
  if (!ok) throw new Error('copy failed');
}

export default function ShoppingList({ plan, recipes }: { plan: Plan; recipes: Recipe[] }) {
  const groups = useMemo(() => buildShoppingList(plan, recipes), [plan, recipes]);
  const [copyLabel, setCopyLabel] = useState('Copy list');

  const copyList = () => {
    const text = groups.flatMap(g => g.items.map(i => i.label)).join('\n');
    copyText(text)
      .then(() => setCopyLabel('Copied!'), () => setCopyLabel("Couldn't copy"))
      .then(() => setTimeout(() => setCopyLabel('Copy list'), 1800));
  };

  return (
    <section className="shopping-section" id="shoppingSection">
      <div className="shopping-header">
        <Heading size="medium" as="h2">Shopping list</Heading>
        <Button id="copyListBtn" iconBefore={CopyIcon} onClick={copyList}>
          {copyLabel}
        </Button>
      </div>
      <div id="shoppingGrid">
        {groups.map((g, groupIndex) => (
          <div className="shopping-group" key={g.name}>
            <h3 className="shopping-group-heading">{g.name}</h3>
            <div className="shopping-grid">
              {g.items.map((item, i) => (
                <div className="shopping-item" data-sort-key={item.sortKey} key={item.sortKey + item.label}>
                  <Checkbox id={`shop-${groupIndex}-${i}`} label={item.label} />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
