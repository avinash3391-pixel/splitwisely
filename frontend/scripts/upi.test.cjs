const test = require('node:test');
const assert = require('node:assert/strict');
const { upiUri } = require('../src/utils/upi.ts');

test('encodes recipient names and fixes the requested amount to paise', () => {
  const target = {upi_id:'sam@bank',name:'Sam & Co. + मित्र'};
  const link=new URL(upiUri(target,'87.5'));
  assert.equal(link.protocol,'upi:');
  assert.equal(link.hostname,'pay');
  assert.deepEqual(Object.fromEntries(link.searchParams),{pa:target.upi_id,pn:target.name,am:'87.50',cu:'INR'});
});
test('refuses malformed payment amounts and recipient addresses', () => {
  for (const amount of ['0','1.001','-5','1e3','1000000001','12x']) {
    assert.throws(()=>upiUri({upi_id:'sam@bank',name:'Sam'},amount));
  }
  assert.throws(()=>upiUri({upi_id:'sam@bank&am=8',name:'Sam'},'87.50'));
});
