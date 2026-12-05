/**
 * Sheladiya Consultancy - Form & API Integration Service
 * Prepares and standardizes consultation, contact inquiry, and appointment payloads
 * for seamless integration with Spring Boot REST Controllers.
 */

const PRODUCTION_BACKEND_ORIGIN = 'https://sheladiya-backend.onrender.com';
const DEFAULT_REQUEST_TIMEOUT_MS = 65000;
let lastWakeUpAttemptMs = 0;

/**
 * Resolves the backend base URL cleanly:
 * 1. Checks VITE_API_URL or VITE_API_BASE_URL from Vite environment variables.
 * 2. Normalizes trailing slashes and appends /api/v1 when needed.
 * 3. Guarantees an absolute Render URL in production so POST requests never hit Vercel static hosting.
 */
export const getApiBaseUrl = () => {
  const envUrl = typeof import.meta !== 'undefined' && import.meta.env
    ? (import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL)
    : null;

  const isLocalhost = typeof window !== 'undefined'
    && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  if (!envUrl || !envUrl.trim()) {
    return `${PRODUCTION_BACKEND_ORIGIN}/api/v1`;
  }

  let cleanUrl = envUrl.trim().replace(/\/+$/, '');

  // Only allow relative /api paths on localhost dev proxy; enforce absolute Render URL in production
  if (cleanUrl.startsWith('/') && !isLocalhost) {
    return `${PRODUCTION_BACKEND_ORIGIN}/api/v1`;
  }

  if (cleanUrl.startsWith('http') && !cleanUrl.includes('/api')) {
    cleanUrl = `${cleanUrl}/api/v1`;
  }

  return cleanUrl;
};

/**
 * Builds a complete endpoint URL under /api/v1 or root /api.
 */
const buildApiUrl = (endpointPath) => {
  const base = getApiBaseUrl().replace(/\/+$/, '');
  const cleanPath = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`;
  return `${base}${cleanPath}`;
};

/**
 * Builds the root /api/health URL (strips trailing /v1 if present).
 */
const buildKeepAliveHealthUrl = () => {
  const base = getApiBaseUrl().replace(/\/+$/, '');
  if (base.endsWith('/api/v1')) {
    return `${base.slice(0, -3)}/health`;
  }
  if (base.endsWith('/api')) {
    return `${base}/health`;
  }
  return `${base}/api/health`;
};

/**
 * Wrapper around fetch() with AbortController timeout so requests never hang indefinitely.
 */
const fetchWithTimeout = async (url, options = {}, timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS) => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      ...options,
      mode: 'cors',
      signal: controller.signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('The chambers server took too long to respond (cold start timeout). Please wait a few seconds and click submit again.');
    }
    if (err.message && (err.message.includes('Failed to fetch') || err.message.includes('NetworkError') || err.message.includes('Load failed'))) {
      throw new Error('Unable to connect to the backend server. Please verify your internet connection or try again in a moment.');
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
};

/**
 * Safely extracts an informative error message from any non-2xx HTTP response.
 */
const parseErrorMessage = async (response, fallbackMessage) => {
  if (response.status === 405) {
    return 'HTTP 405 Method Not Allowed: Please verify VITE_API_URL points to the Render backend.';
  }

  const rawText = await response.text().catch(() => '');
  if (rawText) {
    try {
      const parsed = JSON.parse(rawText);
      if (parsed && parsed.message) {
        return parsed.message;
      }
    } catch {
      // Non-JSON response (e.g., Render 502/503 gateway HTML)
    }
  }

  if (response.status === 502 || response.status === 503 || response.status === 504) {
    return `Backend server is temporarily waking up or unavailable (HTTP ${response.status}). Please retry in a few seconds.`;
  }

  return `${fallbackMessage} (HTTP ${response.status})`;
};

/**
 * Validates basic email formatting
 */
export const isValidEmail = (email) => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(String(email).toLowerCase().trim());
};

/**
 * Validates basic telephone formatting (Indian 10-digit or international format with +)
 */
export const isValidPhone = (phone) => {
  const cleanPhone = String(phone).replace(/[\s\-()]/g, '');
  const phoneRegex = /^(\+?[0-9]{1,4})?[0-9]{7,14}$/;
  return phoneRegex.test(cleanPhone) && cleanPhone.length >= 8;
};

/**
 * Fires a lightweight non-blocking GET /api/health keep-alive ping to wake up
 * Render free-tier instances before a visitor submits a form.
 */
export const wakeUpBackend = () => {
  const now = Date.now();
  if (now - lastWakeUpAttemptMs < 300000) {
    return;
  }
  lastWakeUpAttemptMs = now;

  const healthUrl = buildKeepAliveHealthUrl();
  fetch(healthUrl, { method: 'GET', mode: 'cors' }).catch(() => {
    // Non-blocking warm-up ping; errors handled during explicit form submission
  });
};

/**
 * Submits Contact Form inquiry to Spring Boot /api/v1/contact
 *
 * @param {Object} contactData
 * @returns {Promise<{success: boolean, mode: string, data?: any, message?: string}>}
 */
export const submitContactInquiry = async (contactData) => {
  if (!contactData.fullName || contactData.fullName.trim().length < 2) {
    throw new Error('Please enter a valid full name (minimum 2 characters).');
  }

  if (!isValidPhone(contactData.phone)) {
    throw new Error('Please provide a valid direct contact telephone number.');
  }

  if (!isValidEmail(contactData.email)) {
    throw new Error('Please enter a valid official email address.');
  }

  if (!contactData.disclaimerAgreed) {
    throw new Error('You must review and acknowledge the voluntary consultation disclaimer.');
  }

  const payload = {
    fullName: contactData.fullName.trim(),
    phone: contactData.phone.trim(),
    email: contactData.email.trim().toLowerCase(),
    practiceArea: contactData.practiceArea || 'general',
    message: contactData.message && contactData.message.trim().length >= 10
      ? contactData.message.trim()
      : 'Preliminary client inquiry submitted via web portal.',
    disclaimerAgreed: Boolean(contactData.disclaimerAgreed),
    submittedAt: new Date().toISOString(),
  };

  const apiUrl = buildApiUrl('/contact');

  const response = await fetchWithTimeout(apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (response.ok) {
    const result = await response.json().catch(() => ({}));
    return {
      success: true,
      mode: 'live_backend',
      message: result.message || 'Your inquiry has been transmitted to our chambers registry.',
      data: result,
    };
  }

  const errorMessage = await parseErrorMessage(response, 'Unable to submit inquiry');
  throw new Error(errorMessage);
};

/**
 * Submits Consultation Booking to Spring Boot /api/v1/consultations
 *
 * @param {Object} consultationData
 * @returns {Promise<{success: boolean, mode: string, data?: any, message?: string, referenceNumber?: string}>}
 */
export const scheduleConsultationInquiry = async (consultationData) => {
  if (!consultationData.name || consultationData.name.trim().length < 2) {
    throw new Error('Please enter your full name or enterprise entity name.');
  }

  if (!isValidPhone(consultationData.phone)) {
    throw new Error('Please provide a valid contact telephone number.');
  }

  if (!isValidEmail(consultationData.email)) {
    throw new Error('Please enter a valid email address.');
  }

  if (!consultationData.agreed) {
    throw new Error('Please acknowledge the voluntary consultation declaration.');
  }

  const payload = {
    name: consultationData.name.trim(),
    phone: consultationData.phone.trim(),
    email: consultationData.email.trim().toLowerCase(),
    service: consultationData.service || 'Legal Services',
    mode: consultationData.mode || 'in-person',
    preferredDate: consultationData.preferredDate || null,
    notes: consultationData.notes ? consultationData.notes.trim() : '',
    agreed: Boolean(consultationData.agreed),
    submittedAt: new Date().toISOString(),
  };

  const apiUrl = buildApiUrl('/consultations');

  const response = await fetchWithTimeout(apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (response.ok) {
    const result = await response.json().catch(() => ({}));
    return {
      success: true,
      mode: 'live_backend',
      referenceNumber: result?.data?.referenceNumber || null,
      message: result.message || 'Your appointment request has been scheduled.',
      data: result,
    };
  }

  const errorMessage = await parseErrorMessage(response, 'Unable to schedule consultation');
  throw new Error(errorMessage);
};

/**
 * Books a confirmed calendar appointment to Spring Boot /api/v1/appointments
 *
 * @param {Object} appointmentData
 * @returns {Promise<{success: boolean, mode: string, data?: any, message?: string}>}
 */
export const bookAppointment = async (appointmentData) => {
  if (!appointmentData.title || appointmentData.title.trim().length < 3) {
    throw new Error('Please provide an appointment subject or purpose.');
  }

  if (!appointmentData.scheduledAt) {
    throw new Error('Please select an appointment date and time.');
  }

  const payload = {
    title: appointmentData.title.trim(),
    scheduledAt: appointmentData.scheduledAt,
    durationMinutes: appointmentData.durationMinutes || 45,
    mode: appointmentData.mode || 'in-person',
    meetingLinkOrVenue: appointmentData.meetingLinkOrVenue || 'Chambers Office',
    notes: appointmentData.notes ? appointmentData.notes.trim() : '',
    consultationReference: appointmentData.consultationReference || null,
  };

  const apiUrl = buildApiUrl('/appointments');

  const response = await fetchWithTimeout(apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (response.ok) {
    const result = await response.json().catch(() => ({}));
    return {
      success: true,
      mode: 'live_backend',
      message: result.message || 'Appointment confirmed successfully.',
      data: result,
    };
  }

  const errorMessage = await parseErrorMessage(response, 'Unable to book appointment');
  throw new Error(errorMessage);
};

/**
 * Checks backend health status from Spring Boot /api/health
 */
export const checkBackendHealth = async () => {
  const apiUrl = buildKeepAliveHealthUrl();

  try {
    const response = await fetchWithTimeout(apiUrl, { method: 'GET' }, 15000);
    if (response.ok) {
      return await response.json();
    }
    return { status: 'DOWN', db: 'disconnected', code: response.status };
  } catch {
    return { status: 'DOWN', db: 'unreachable' };
  }
};
