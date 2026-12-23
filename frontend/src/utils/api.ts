import { getSessionToken } from './session';

const BACKEND_URL = (process.env.EXPO_PUBLIC_BACKEND_URL || 'http://localhost:8000').replace(/\/+$/, '');

export class ApiError extends Error { constructor(public status:number,message:string){super(message);this.name='ApiError';} }

class ApiClient {
  private async getToken(): Promise<string | null> {
    return getSessionToken();
  }

  async fetch(endpoint: string, options: RequestInit = {}): Promise<any> {
    const token = await this.getToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string> || {}),
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const url = `${BACKEND_URL}${endpoint}`;
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),endpoint.includes('xlsx') || endpoint.includes('/ai/') ? 60000 : 20000);
    let response:Response;
    try{response=await fetch(url,{...options,headers,signal:controller.signal});}finally{clearTimeout(timer);}

    if (!response.ok) {
      const errorText = await response.text();
      let detail = errorText;
      try { const parsed = JSON.parse(errorText); detail = typeof parsed.detail === 'string' ? parsed.detail : 'Please check the entered values.'; } catch {}
      throw new ApiError(response.status,detail || `Request failed: ${response.status}`);
    }

    if (response.headers.get('content-type')?.includes('spreadsheetml.sheet')) return response.arrayBuffer();
    return response.headers.get('content-type')?.includes('text/csv') ? response.text() : response.json();
  }

  get(endpoint: string) {
    return this.fetch(endpoint);
  }

  post(endpoint: string, body: any) {
    return this.fetch(endpoint, { method: 'POST', body: JSON.stringify(body) });
  }

  put(endpoint: string, body: any) {
    return this.fetch(endpoint, { method: 'PUT', body: JSON.stringify(body) });
  }

  delete(endpoint: string) {
    return this.fetch(endpoint, { method: 'DELETE' });
  }
}

export const api = new ApiClient();
