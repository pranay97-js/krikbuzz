# Local credentials

Use the root .env file. Never paste secrets into chat, include them in screenshots or prefix them with VITE_. The local launcher uses the existing PostgreSQL, Redis, JWT and administrator settings. No domain or cloud account is needed. The admin login uses ADMIN_EMAIL and ADMIN_PASSWORD. Changing either requires a new seed.

## Hosted AI

Pick one provider. Enter its API key in AI_KEY and choose the matching AI_PROVIDER. Leave AI_MODEL blank to use the defaults below.

| AI_PROVIDER | Key source | Default model |
|---|---|---|
| groq | [Groq Console](https://console.groq.com/keys) | openai/gpt-oss-20b |
| gemini | [Google AI Studio](https://aistudio.google.com/apikey) | gemini-3.1-flash-lite |

Use a key with access to the selected text model and enough quota for the demo. There is no separate moderation credential. The selected provider receives chat text for moderation, synthetic score facts and approved wording options. Hosted requests can incur charges. At a two-second interval AI_COMMENTARY=on can make about 30 commentary calls per minute plus retries, summaries, questions and chat. Set AI_COMMENTARY=off **before saving a key** to use deterministic ball commentary with hosted moderation, summaries and questions. Clearing AI_KEY switches off all hosted requests and blocks unmoderated chat. Save the provider and its key together.

## Wicket alerts

The setup script generates VAPID_PUBLIC and VAPID_PRIVATE locally. Keep that pair stable. For an older installation missing both keys use npm.cmd run push:keys. Existing keys are retained. Set VAPID_CONTACT to a real public mailto: address or HTTPS support URL to enable background Web Push. This contact may be visible to the browser's push service. Do not enter an email password.

Open the production preview in a supported browser and sign in. Press the bell and allow notifications. With no contact configured, the open tab uses the live feed. With background push configured, the browser registers a push endpoint. If you already opted into open-tab alerts, turn them off and enable them again after adding the contact. Press the bell again to unsubscribe. Browser settings, OS notification permissions and internet access affect delivery. Browser push endpoints are created by the browser. No Firebase server key is required.

## Voice

Press the microphone in Ask the match, allow microphone access, speak and stop. Check or edit the transcript before submitting it. The browser's speech implementation may use a network service. No speech API key is read by this app. Typed questions are always available.

## Verification

On this local fixture LOCAL_INTEGRATIONS=1 watches .env for changes to the AI and VAPID settings. Allow about two seconds. A production process requires a restart. The admin operations view includes server-side configuration status. Use npm.cmd run integrations:check for a local check that hides keys. Run npm.cmd run integrations:live for an explicit live check with two moderation examples and one commentary request. Run npm.cmd run test:integration on the isolated fixture for a positive chat broadcast test when AI_KEY is present. That suite creates fans and advances play.

## Short commentary demo

New setups default to AI_COMMENTARY=off. In Admin select **Run AI commentary for six deliveries** and confirm. The provider is eligible for the next six delivery events for up to 60 seconds. Later deliveries automatically use local commentary. A timeout can still produce a fallback. This switch does not disable hosted questions, moderation, regeneration or innings summaries. Clear AI_KEY to prevent all hosted use.
