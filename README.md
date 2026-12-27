# Planner: an app for iPhone and Mac

It installs from the browser, has its own icon and window, and works offline.
These files hold only the app. Your own planner data is never in them.

## Part 1. Put it online with GitHub Pages

1. On GitHub, create a new **public** repository, for example `planner`.
2. Choose **Add file > Upload files**. Drag in everything inside this folder, including the `fonts`, `icons` and `lib` folders. Commit.
3. Open **Settings > Pages**. Under "Branch", choose `main` and `/ (root)`, then Save.
4. After a minute or two the app is at `https://raziyathahira44-del.github.io/planner/`.

## Part 2. Turn on sync between iPhone and Mac

Without this part, each device keeps its own separate planner.

1. Create a free project at https://supabase.com.
2. Open **SQL Editor**, paste all of `supabase.sql`, and press Run.
3. In the project's API settings, copy the **Project URL** and the **publishable** (or "anon public") key.
   Never use the secret or service_role key. The publishable key is meant to be public: the database rules in `supabase.sql` are what protect your data.
4. In your GitHub repository, edit `config.js` and paste both values between the quotes. Commit.
5. In Supabase, open the Authentication URL settings and set **Site URL** to your app's address from Part 1, so the confirmation email opens the right page.
6. Create your account in the app (Part 4), then turn off new sign-ups in Supabase's Authentication settings so nobody else can join.

## Part 3. Install it

- **Mac, Safari** (macOS Sonoma or later): open the address, then **File > Add to Dock**.
- **Mac, Chrome**: open the address, then click the install icon in the address bar.
- **iPhone, Safari**: open the address, tap **Share > Add to Home Screen**.

Always open it from the icon. The icon and the browser tab keep separate storage.

## Part 4. Bring in your planner

1. On the Mac, open the app. On the setup question, choose **I already have a planner**.
2. Under **Settings > Sync and backup**, choose **Restore a backup** and pick `planner-backup.json`.
3. In the same place, enter an email and a new password and choose **Create account**. Confirm the email, then sign in.
4. On the iPhone, choose **I already have a planner** and sign in with the same details. Don't restore the backup again.

## Good to know

- Offline changes sync when you're back online. If both devices change the same item, the newest change wins.
- Save a backup file now and then, above all if you don't use sync.
- Keep backup files out of the GitHub repository. They contain your personal data.
- After changing any app file other than `config.js`, raise `VERSION` in `sw.js`, or devices will keep the old copy.
- There are no reminders. Those need a server that sends notifications.
