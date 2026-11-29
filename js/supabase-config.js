// MediGuide-XAI Supabase configuration
// 1. Create a Supabase project at https://supabase.com
// 2. Go to Project Settings -> API
// 3. Replace the values below with your project URL and anon (public) key.

// IMPORTANT: Use only the publishable (anon) key in the browser.
// Do NOT put the secret key in frontend code.
window.SUPABASE_URL = "https://xlhfntcmuhemuimzbdat.supabase.co";
window.SUPABASE_ANON_KEY = "sb_publishable_cU1yxAGMeX3y9n0jxl5PRg_rsuXnR74";

// Initialize the Supabase client if the CDN library is available.
if (typeof supabase !== "undefined" && supabase.createClient) {
  window.supabaseClient = supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);
} else {
  // Fallback: load the client lazily when the library becomes available.
  window.addEventListener("load", () => {
    if (typeof supabase !== "undefined" && supabase.createClient && !window.supabaseClient) {
      window.supabaseClient = supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);
    }
  });
}
