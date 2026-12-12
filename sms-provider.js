// sms-provider.js — thin wrapper around the sms-bus.com REST API.
//
// index.js requires this module in three places:
//   • /api/numbers/request  -> getCountryCode() / getServiceCode() / getNumber()
//   • /api/numbers/:id (DELETE) -> cancel()
//   • loadProviderMaps()     -> setMaps()
//
// It keeps the country/service maps that loadProviderMaps() populates from the
// sms-bus list endpoints, and proxies getNumber/cancel to sms-bus. Returning a
// consistent shape ({ success, requestId, phone } / { success, message }) keeps
// the calling routes simple and avoids per-route fetch logic.

var SMS_API_TOKEN = process.env.SMS_API_KEY || 'd4a7951968ed4e59a647a0ac1d1af637';
var SMS_API_BASE = 'https://sms-bus.com/api/control';

// Maps populated by setMaps(). Defaults to empty; loadProviderMaps() fills them.
var serviceCodeMap = {}; // { "tg": "1", "wa": "2", ... }  (sms-bus code -> numeric id)
var countryCodeMap = {}; // { "us": "12", "gb": "16", ... } (ISO code -> numeric id)

function setMaps(serviceMap, countryMap) {
  if (serviceMap && typeof serviceMap === 'object') serviceCodeMap = serviceMap;
  if (countryMap && typeof countryMap === 'object') countryCodeMap = countryMap;
}

function getCountryCode(isoCode) {
  if (!isoCode) return null;
  var key = String(isoCode).toLowerCase().trim();
  return countryCodeMap[key] || null;
}

function getServiceCode(serviceName, serviceId) {
  // Prefer the explicit id if it already looks numeric; otherwise map by name/code.
  if (serviceId && /^\d+$/.test(String(serviceId))) return String(serviceId);
  if (serviceName) {
    var key = String(serviceName).toLowerCase().trim();
    if (serviceCodeMap[key]) return String(serviceCodeMap[key]);
  }
  if (serviceId) {
    var key2 = String(serviceId).toLowerCase().trim();
    if (serviceCodeMap[key2]) return String(serviceCodeMap[key2]);
  }
  return null;
}

// Buy a number from sms-bus. Returns { success, requestId, phone } on success.
async function getNumber(projectId, countryId) {
  try {
    var url = SMS_API_BASE + '/get/number?token=' + encodeURIComponent(SMS_API_TOKEN) +
      '&country_id=' + encodeURIComponent(String(countryId)) +
      '&project_id=' + encodeURIComponent(String(projectId));
    var response = await fetch(url, { signal: AbortSignal.timeout(20000) });
    var data = await response.json();
    if (!data || data.code !== 200) {
      return { success: false, error: (data && (data.message || data.error)) || 'No number available' };
    }
    var payload = data.data || data;
    var requestId = payload.request_id || payload.id || payload.activation_id || payload.order_id;
    var phone = payload.number || payload.phone || payload.phone_number;
    if (!requestId || !phone) {
      return { success: false, error: 'Provider response missing id or phone' };
    }
    return { success: true, requestId: String(requestId), phone: String(phone) };
  } catch (err) {
    return { success: false, error: 'Could not reach SMS provider: ' + err.message };
  }
}

// Cancel an activation (status=8 = cancel/refund on sms-bus). Best-effort.
async function cancel(requestId) {
  try {
    var url = SMS_API_BASE + '/set/status?token=' + encodeURIComponent(SMS_API_TOKEN) +
      '&request_id=' + encodeURIComponent(String(requestId)) + '&status=8';
    var response = await fetch(url, { signal: AbortSignal.timeout(15000) });
    var data = await response.json();
    return { success: data && data.code === 200, message: data && data.message };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

module.exports = {
  setMaps: setMaps,
  getCountryCode: getCountryCode,
  getServiceCode: getServiceCode,
  getNumber: getNumber,
  cancel: cancel
};
