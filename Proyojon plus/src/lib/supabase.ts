import { createClient } from '@supabase/supabase-js';


// Initialize database client
const supabaseUrl = 'https://nnfohfbvrjvngqlgvlez.databasepad.com';
const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCIsImtpZCI6IjI1YzU5OTZjLTU3NzMtNDhkZi1iZTc3LWRjY2Q5NzcxMWVkZCJ9.eyJwcm9qZWN0SWQiOiJubmZvaGZidnJqdm5ncWxndmxleiIsInJvbGUiOiJhbm9uIiwiaWF0IjoxNzczNTIxMjMyLCJleHAiOjIwODg4ODEyMzIsImlzcyI6ImZhbW91cy5kYXRhYmFzZXBhZCIsImF1ZCI6ImZhbW91cy5jbGllbnRzIn0.t4voRcuUqa-ss_eYsget3238DdrRCGtR7rSC5i-0o98';
const supabase = createClient(supabaseUrl, supabaseKey);


export { supabase };