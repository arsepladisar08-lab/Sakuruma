import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  inferBankTxType,
  parseIndonesianAmount,
  parseIndonesianBankNotification,
} from './idBankEmailParser.ts';
import {
  extractSpreadsheetIdFromInput,
  generateZeroCasaGmailBridgeScript,
} from './gmailBridgeScript.ts';

describe('idBankEmailParser', () => {
  it('parses Indonesian Rp format with dot thousands and decimal cents', () => {
    assert.equal(parseIndonesianAmount('Transaksi berhasil Rp 145.500,00 di Indomaret'), 145500);
    assert.equal(parseIndonesianAmount('Nominal: IDR 1,250,000.00'), 1250000);
    assert.equal(parseIndonesianAmount('Total sebesar Rp42.000'), 42000);
  });

  it('infers EXPENSE, INCOME, and TRANSFER accurately', () => {
    assert.equal(inferBankTxType('Pembayaran QRIS berhasil di Kopi Kenangan Rp 35.000'), 'EXPENSE');
    assert.equal(inferBankTxType('Dana masuk dari PT Maju Bersama sebesar Rp 8.500.000 gaji'), 'INCOME');
    assert.equal(inferBankTxType('Top up GoPay berhasil sebesar Rp 250.000 melalui myBCA'), 'TRANSFER');
  });

  it('extracts merchant, wallet hint, category, and deterministic source_ref', () => {
    const sample =
      'Notifikasi myBCA\nPembayaran QRIS di Kopi Kenangan sebesar Rp 42.000 berhasil pada 11/12/2026.';
    const a = parseIndonesianBankNotification(sample, '2026-12-11T10:00:00.000Z');
    const b = parseIndonesianBankNotification(sample, '2026-12-11T10:05:00.000Z');

    assert.equal(a.amount, 42000);
    assert.equal(a.tx_type, 'EXPENSE');
    assert.equal(a.wallet_hint, 'BCA');
    assert.equal(a.suggested_category_key, 'makan_minum');
    assert.equal(a.confidence, 'HIGH');
    assert.equal(a.source_ref, b.source_ref);
  });
});

describe('gmailBridgeScript generator', () => {
  it('extracts Spreadsheet ID from full Google Sheets URL or raw ID', () => {
    assert.equal(
      extractSpreadsheetIdFromInput('https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/edit#gid=0'),
      '1AbCdEfGhIjKlMnOpQrStUvWxYz'
    );
    assert.equal(extractSpreadsheetIdFromInput('  1abcXYZ_123-456  '), '1abcXYZ_123-456');
  });

  it('generates zero-CASA Apps Script targeting INBOX_DRAFTS with trigger setup', () => {
    const code = generateZeroCasaGmailBridgeScript({
      familyName: 'Keluarga Budi',
      spreadsheetId: '1abcXYZ123',
      lookbackDays: 14,
      intervalMinutes: 10,
    });
    assert.match(code, /ACCOUNT_MODE: 'owner'/);
    assert.match(code, /SHEET_NAME: 'INBOX_DRAFTS'/);
    assert.match(code, /LOOKBACK_DAYS: 14/);
    assert.match(code, /INTERVAL_MINUTES: 10/);
    assert.match(code, /function setupSakurumaGmailTrigger\(\)/);
    assert.match(code, /function syncSakurumaGmailDrafts\(\)/);
    assert.match(code, /SPREADSHEET_ID: '1abcXYZ123'/);
    assert.match(code, /function testSakurumaGmailScan\(\)/);
    assert.match(code, /SpreadsheetApp\.openById/);
    assert.match(code, /LockService\.getScriptLock/);
    assert.match(code, /GmailApp\.search/);
  });

  it('generates partner standalone script with unique member slug and merchant tag', () => {
    const code = generateZeroCasaGmailBridgeScript({
      familyName: 'Keluarga Budi',
      spreadsheetId: 'https://docs.google.com/spreadsheets/d/1PartnerSheetID999/edit',
      accountMode: 'partner',
      memberLabel: 'Istri (Bunda)!',
      lookbackDays: 7,
      intervalMinutes: 15,
    });
    assert.match(code, /ACCOUNT_MODE: 'partner'/);
    assert.match(code, /MEMBER_LABEL: 'Istri Bunda'/);
    assert.match(code, /MEMBER_SLUG: 'istri_bunda'/);
    assert.match(code, /SPREADSHEET_ID: '1PartnerSheetID999'/);
    assert.match(code, /https:\/\/script\.new/);
    assert.match(code, /'gmail_' \+ SAKURUMA_GMAIL_CONFIG\.MEMBER_SLUG \+ '_'/);
  });
});
