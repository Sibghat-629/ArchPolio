export function SetupNotice() {
  return (
    <main className="setup-screen">
      <article>
        <p className="eyebrow">ONE LAST SETUP STEP</p>
        <h1>Connect your Supabase project</h1>
        <p>
          Copy <code>.env.example</code> to <code>.env.local</code>, then add your
          Supabase project URL and anon key. Apply the SQL migration and seed
          materials in the Supabase SQL Editor. Auth, database access, and
          portfolio photos are powered by your Supabase project.
        </p>
      </article>
    </main>
  );
}
