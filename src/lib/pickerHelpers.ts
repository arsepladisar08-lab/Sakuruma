export interface CategoryLike {
  category_key: string;
  label: string;
}

export interface WalletLike {
  wallet_id: string;
  name: string;
  ownership_type: 'SHARED' | 'PERSONAL';
}

export interface VisibleQuickCategoriesResult<T extends CategoryLike> {
  visible: T[];
  hiddenCount: number;
  hasMore: boolean;
}

/**
 * Limits quick-category chips to a crisp collapsed row while ALWAYS keeping
 * the currently selected category visible so the user never loses context.
 */
export function getVisibleQuickCategories<T extends CategoryLike>(
  categories: readonly T[],
  selectedKey: string,
  expanded: boolean,
  maxCollapsed = 4
): VisibleQuickCategoriesResult<T> {
  if (categories.length <= maxCollapsed) {
    return {
      visible: [...categories],
      hiddenCount: 0,
      hasMore: false,
    };
  }

  if (expanded) {
    return {
      visible: [...categories],
      hiddenCount: 0,
      hasMore: true,
    };
  }

  const base = categories.slice(0, maxCollapsed);
  const selectedInBase = base.some((c) => c.category_key === selectedKey);
  if (!selectedInBase && selectedKey) {
    const selectedItem = categories.find((c) => c.category_key === selectedKey);
    if (selectedItem) {
      const next = [...base.slice(0, Math.max(0, maxCollapsed - 1)), selectedItem];
      return {
        visible: next,
        hiddenCount: categories.length - next.length,
        hasMore: true,
      };
    }
  }

  return {
    visible: base,
    hiddenCount: categories.length - base.length,
    hasMore: true,
  };
}

export interface GroupedWalletsResult<T extends WalletLike> {
  shared: T[];
  personal: T[];
  totalMatches: number;
}

/**
 * Filters wallets by search text (matching name or scope keywords) and groups
 * them cleanly into Shared ("Bersama") and Personal ("Pribadi") buckets.
 */
export function groupAndFilterWallets<T extends WalletLike>(
  wallets: readonly T[],
  query: string
): GroupedWalletsResult<T> {
  const normalized = query.trim().toLowerCase();
  const matched = normalized
    ? wallets.filter((w) => {
        const scopeWord = w.ownership_type === 'SHARED' ? 'bersama' : 'pribadi';
        return (
          w.name.toLowerCase().includes(normalized) ||
          scopeWord.includes(normalized)
        );
      })
    : [...wallets];

  const shared: T[] = [];
  const personal: T[] = [];
  for (const w of matched) {
    if (w.ownership_type === 'SHARED') shared.push(w);
    else personal.push(w);
  }

  return {
    shared,
    personal,
    totalMatches: matched.length,
  };
}
