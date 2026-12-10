const API = 'https://api.zarinpal.com/pg/v4/payment/';
const AUTHORITY = /^[A-Za-z0-9_-]{8,128}$/;
const ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const amount = (value) => typeof value === 'string' && /^[1-9][0-9]{0,12}$/.test(value) &&
  Number(value) <= 1e12 ? Number(value) : null;

// No live transport by default. This adapter is not mounted in the web server.
export function createZarinpalCandidate({merchantId, callbackOrigin, request}) {
  const origin = new URL(callbackOrigin);
  if (!ID.test(merchantId || '') || origin.protocol!=='https:' || origin.origin!==callbackOrigin ||
    typeof request!=='function') throw new TypeError('Expected explicit gateway settings.');
  async function send(operation, body) {
    const response = await request(API+operation+'.json',{
      method:'POST', headers:{'content-type':'application/json','accept':'application/json'},
      redirect:'error', signal:AbortSignal.timeout(8000), body:JSON.stringify({merchant_id:merchantId,...body})
    });
    if(!response.ok)return null;
    return (await response.json())?.data ?? null;
  }
  return {
    id:'zarinpal',
    async start({orderId,amountIrr}) {
      const expected=amount(amountIrr);
      if(!ID.test(orderId||'')||!expected)return null;
      const callback=new URL('/api/native-subscription/payment-return',origin);
      callback.searchParams.set('order',orderId);
      const data=await send('request',{ amount:expected, callback_url:callback.href, description:'Lexipfad subscription' });
      if(data?.code!==100 || typeof data.authority!=='string' || !AUTHORITY.test(data.authority))return null;
      return { authority:data.authority, redirectUrl:'https://www.zarinpal.com/pg/StartPay/'+data.authority };
    },
    async verify({authority,amountIrr}) {
      const expected=amount(amountIrr);
      if(!expected||typeof authority!=='string'||!AUTHORITY.test(authority))return null;
      const data=await send('verify',{ amount:expected, authority });
      // An already-confirmed provider response without a local receipt requires reconciliation.
      if(data?.code!==100 || (data.amount!=null && data.amount!==expected))return null;
      const ref=Number.isSafeInteger(data.ref_id)?String(data.ref_id):data.ref_id;
      if(typeof ref!=='string'||!/^[1-9][0-9]{0,30}$/.test(ref))return null;
      return { status:'paid', authority, amountIrr, receipt:ref };
    }
  };
}
