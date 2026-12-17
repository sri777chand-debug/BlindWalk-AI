const { withAndroidManifest } = require('@expo/config-plugins');

/**
 * Declares Android 11+ (API 30+) package visibility queries for `tel:` URIs
 * so `Linking.canOpenURL('tel:...')` and opening the phone dialer with
 * `ACTION_DIAL` / `ACTION_VIEW` work reliably without placing silent calls.
 */
module.exports = function withPhoneDialerQueries(config) {
  return withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults.manifest;
    if (!manifest.queries) {
      manifest.queries = [];
    }

    let queriesEntry = manifest.queries[0];
    if (!queriesEntry) {
      queriesEntry = {};
      manifest.queries.push(queriesEntry);
    }

    if (!Array.isArray(queriesEntry.intent)) {
      queriesEntry.intent = [];
    }

    const ensureTelIntent = (actionName) => {
      const exists = queriesEntry.intent.some(
        (intentItem) =>
          intentItem.action?.some((a) => a.$?.['android:name'] === actionName) &&
          intentItem.data?.some((d) => d.$?.['android:scheme'] === 'tel')
      );
      if (!exists) {
        queriesEntry.intent.push({
          action: [{ $: { 'android:name': actionName } }],
          data: [{ $: { 'android:scheme': 'tel' } }],
        });
      }
    };

    ensureTelIntent('android.intent.action.DIAL');
    ensureTelIntent('android.intent.action.VIEW');

    return modConfig;
  });
};
