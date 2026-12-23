// Opening a payment intent is independent of recording a completed settlement.
export function validPaymentAmount(value: string) {
  return /^\d+(?:\.\d{1,2})?$/.test(value.trim()) && Number(value)>0 && Number(value)<=1e9;
}
export function upiUri(recipient: {upi_id:string; name:string}, value: string) {
  if (!validPaymentAmount(value) || !/^[A-Za-z0-9._-]{2,100}@[A-Za-z0-9.-]{2,64}$/.test(recipient.upi_id)) {
    throw new Error('Check the payment amount and UPI address.');
  }
  return 'upi://pay?pa='+encodeURIComponent(recipient.upi_id)+'&pn='+encodeURIComponent(recipient.name)+
    '&am='+Number(value).toFixed(2)+'&cu=INR';
}
