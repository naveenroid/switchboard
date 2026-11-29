# Connect a Next.js site to Switchboard

This is the exact helper used on [basrealestates.in](https://www.basrealestates.in), a land and property agency's website, to put parts of the site behind switches.

1. Install the SDK: `npm install flagsmith`
2. Copy [`flags.tsx`](flags.tsx) to `src/lib/flags.tsx` and list your flags with their **current** behavior as the default:

   ```ts
   export const FLAG_DEFAULTS = {
     whatsapp_button: true,
     show_prices: true,
   } as const;
   ```

3. Wrap the app in `src/app/layout.tsx`:

   ```tsx
   <body>
     <FlagsProvider>{children}</FlagsProvider>
   </body>
   ```

4. Use a flag anywhere in a client component:

   ```tsx
   const whatsappOn = useFlag("whatsapp_button");
   return <>{whatsappOn && <WhatsAppButton />}</>;
   ```

5. Point it at your Flagsmith in `.env.local`:

   ```env
   NEXT_PUBLIC_FLAGSMITH_ENVIRONMENT_KEY=<Production key from `docker compose logs seed`>
   NEXT_PUBLIC_FLAGSMITH_API_URL=http://localhost:8000/api/v1/
   ```

Then create flags with the same names in Flagsmith (the seed step does this for the Bas Real Estate demo). Switchboard shows each one as a switch, with live usage, because the helper runs the SDK with `enableAnalytics: true`.

**Safe by default:** until Flagsmith answers, or if the key isn't set, every flag uses its default, so adding this changes nothing until someone flips a switch.
