import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveWalletBrand } from './walletBrands.ts';

test('resolveWalletBrand mendeteksi bank utama dan e-wallet Indonesia dengan akurat', () => {
  assert.equal(resolveWalletBrand('BCA Bersama', 'SHARED').id, 'bca');
  assert.equal(resolveWalletBrand('Mandiri Belanja', 'SHARED').id, 'mandiri');
  assert.equal(resolveWalletBrand('BRImo Keluarga', 'SHARED').id, 'bri');
  assert.equal(resolveWalletBrand('BSI Tabungan', 'SHARED').id, 'bsi');
  assert.equal(resolveWalletBrand('Bank Jago Suami', 'PERSONAL').id, 'jago');
  assert.equal(resolveWalletBrand('SeaBank Istri', 'PERSONAL').id, 'seabank');
  assert.equal(resolveWalletBrand('GoPay Pribadi', 'PERSONAL').id, 'gopay');
  assert.equal(resolveWalletBrand('OVO Istri', 'PERSONAL').id, 'ovo');
  assert.equal(resolveWalletBrand('ShopeePay', 'PERSONAL').id, 'shopeepay');
  assert.equal(resolveWalletBrand('Tunai Rumah', 'SHARED').id, 'cash');
});

test('resolveWalletBrand membedakan DANA vs Dana Darurat dan blu vs bulanan', () => {
  assert.equal(resolveWalletBrand('DANA Suami', 'PERSONAL').id, 'dana');
  assert.equal(resolveWalletBrand('Dana Darurat Keluarga', 'SHARED').id, 'savings');
  assert.equal(resolveWalletBrand('blu by BCA Digital', 'PERSONAL').id, 'blu');
  assert.equal(resolveWalletBrand('Pos Bulanan Rumah', 'SHARED').id, 'bank-generic');
});
