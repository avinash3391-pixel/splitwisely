// In-memory handoff avoids leaking receipt details in web URLs.
export type ReceiptItem={name:string;amount:string;participants:string[]};
let draft:{items:ReceiptItem[];description:string;amount:string;currency:string;category:string;fxQuoteId?:string;date?:string}|null=null;
export function storeReceiptDraft(value:NonNullable<typeof draft>){draft=value;}
export function takeReceiptDraft(){const value=draft;draft=null;return value;}
