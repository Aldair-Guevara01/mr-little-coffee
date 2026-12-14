export const dynamic='force-dynamic';
export async function GET(_request:Request,{params}:{params:Promise<{file:string}>}){
  const {file}=await params;
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.webp$/.test(file))return new Response(null,{status:404});
  const base=(process.env.API_INTERNAL_URL||process.env.NEXT_PUBLIC_API_URL||'http://localhost:4000/api').replace(/\/$/,'');
  try{
    const response=await fetch(`${base}/media/products/${file}`,{cache:'no-store',signal:AbortSignal.timeout(10000)});
    if(!response.ok)return new Response(null,{status:response.status===404?404:502});
    return new Response(response.body,{headers:{'Content-Type':'image/webp','Cache-Control':'public, max-age=31536000, immutable','X-Content-Type-Options':'nosniff'}});
  }catch{return new Response(null,{status:502});}
}
