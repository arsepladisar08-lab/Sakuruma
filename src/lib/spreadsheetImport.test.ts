import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  autoDetectColumnMapping,
  buildSampleImportCsv,
  inferTransactionType,
  normalizeImportRows,
  parseDelimitedText,
  parseSpreadsheetDate,
  parseSpreadsheetNumber,
} from './spreadsheetImport.ts';
import { sampleLadderLinePoints, sampleSnakeCurvePoints } from './snakesLadders.ts';
import type { CategoryConfig, WalletRecord } from '../types/contract';

describe('spreadsheetImport — parser & normalizer', () => {
  it('parses Indonesian Rupiah, US numbers, accounting parens, and negatives', () => {
    assert.equal(parseSpreadsheetNumber('Rp 1.500.000'), 1500000);
    assert.equal(parseSpreadsheetNumber('Rp 245.000,00'), 245000);
    assert.equal(parseSpreadsheetNumber('1,250,000.00'), 1250000);
    assert.equal(parseSpreadsheetNumber('-75.000'), -75000);
    assert.equal(parseSpreadsheetNumber('(50.000)'), -50000);
    assert.ok(Number.isNaN(parseSpreadsheetNumber('')));
  });

  it('parses ISO, DD/MM/YYYY, Indonesian text month, and Excel serial dates', () => {
    assert.equal(parseSpreadsheetDate('2026-12-11'), '2026-12-11');
    assert.equal(parseSpreadsheetDate('11/12/2026'), '2026-12-11');
    assert.equal(parseSpreadsheetDate('11 Des 2026'), '2026-12-11');
    assert.equal(parseSpreadsheetDate('45658'), '2025-01-01');
  });

  it('infers transaction types in Bahasa Indonesia and English', () => {
    assert.equal(inferTransactionType('Pemasukan'), 'INCOME');
    assert.equal(inferTransactionType('Pengeluaran'), 'EXPENSE');
    assert.equal(inferTransactionType('Transfer'), 'TRANSFER');
    assert.equal(inferTransactionType('Kredit'), 'INCOME');
    assert.equal(inferTransactionType('Debit'), 'EXPENSE');
  });

  it('auto-detects columns & normalizes sample CSV with deterministic idempotency', () => {
    const table = parseDelimitedText(buildSampleImportCsv(), 'Sample');
    const mapping = autoDetectColumnMapping(table.headers);
    assert.equal(mapping.dateCol, 0);
    assert.equal(mapping.typeCol, 1);
    assert.equal(mapping.amountCol, 2);
    assert.equal(mapping.categoryCol, 3);
    assert.equal(mapping.walletCol, 4);
    assert.equal(mapping.noteCol, 5);

    const wallets: WalletRecord[] = [
      {
        wallet_id: 'w1',
        name: 'Kas Bersama',
        ownership_type: 'SHARED',
        owner_user_id: 'u1',
        currency: 'IDR',
        initial_balance: 0,
        current_balance: 0,
        status: 'ACTIVE',
        created_at: '',
        updated_at: '',
      },
      {
        wallet_id: 'w2',
        name: 'Dompet Pribadi',
        ownership_type: 'PERSONAL',
        owner_user_id: 'u1',
        currency: 'IDR',
        initial_balance: 0,
        current_balance: 0,
        status: 'ACTIVE',
        created_at: '',
        updated_at: '',
      },
    ];
    const categories: CategoryConfig[] = [
      { category_key: 'gaji', label: 'Gaji & Tunjangan', kind: 'INCOME', ownership_scope: 'SHARED', is_active: true },
      { category_key: 'makan', label: 'Makan & Minum', kind: 'EXPENSE', ownership_scope: 'SHARED', is_active: true },
    ];

    const res = normalizeImportRows({
      table,
      mapping,
      wallets,
      categories,
      defaultWalletId: 'w1',
      defaultType: 'EXPENSE',
    });

    assert.equal(res.validRows.length, 4);
    assert.equal(res.skippedRows.length, 0);
    assert.equal(res.totalIncome, 8500000);
    assert.equal(res.totalExpense, 245000 + 180000 + 65000);
    assert.equal(res.validRows[0].wallet_id, 'w1');
    assert.equal(res.validRows[3].wallet_id, 'w2');

    // Deterministic idempotency key check
    const res2 = normalizeImportRows({
      table,
      mapping,
      wallets,
      categories,
      defaultWalletId: 'w1',
      defaultType: 'EXPENSE',
    });
    assert.equal(res.validRows[0].idempotency_key, res2.validRows[0].idempotency_key);
  });

  it('samples smooth ladder line and snake S-curve trajectory points', () => {
    const ladderPts = sampleLadderLinePoints(3, 14, 10, 100);
    assert.equal(ladderPts.length, 11);
    const snakePts = sampleSnakeCurvePoints(16, 6, 12, 100);
    assert.equal(snakePts.length, 13);
  });
});
