// frontend/src/Auth/authApi.js

const defaultBackend =
  typeof window === 'undefined'
    ? 'http://localhost:5000'
    : `${window.location.protocol}//${window.location.hostname}:5000`;

const configuredBackend =
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_BACKEND_URL ||
  defaultBackend;

export const BACKEND_URL =
  String(
    configuredBackend
  ).replace(
    /\/$/,
    ''
  ).replace(
    /\/api$/i,
    ''
  );

let csrfTokenCache =
  null;

let csrfRequest =
  null;

const AUTHENTICATED_TAB_KEY = 'huduma_authenticated_tab';

export function markTabAuthenticated() {
  sessionStorage.setItem(AUTHENTICATED_TAB_KEY, 'true');
}

export function hasAuthenticatedTab() {
  return sessionStorage.getItem(AUTHENTICATED_TAB_KEY) === 'true';
}

export function clearAuthenticatedTab() {
  sessionStorage.removeItem(AUTHENTICATED_TAB_KEY);
}


/*
 * Retrieve the CSRF token issued by the server.
 */
export async function getCsrfToken(
  forceRefresh = false
) {
  if (
    csrfTokenCache &&
    !forceRefresh
  ) {
    return csrfTokenCache;
  }

  if (
    csrfRequest &&
    !forceRefresh
  ) {
    return csrfRequest;
  }

  csrfRequest =
    fetch(
      `${BACKEND_URL}/api/auth/csrf`,
      {
        method: 'GET',

        credentials:
          'include',

        headers: {
          Accept:
            'application/json',
        },
      }
    )
      .then(
        async (
          response
        ) => {
          const data =
            await response
              .json()
              .catch(
                () => ({})
              );

          if (
            !response.ok ||
            !data.csrfToken
          ) {
            throw new Error(
              data.message ||
                'Unable to initialize secure authentication.'
            );
          }

          csrfTokenCache =
            data.csrfToken;

          return csrfTokenCache;
        }
      )
      .finally(
        () => {
          csrfRequest =
            null;
        }
      );

  return csrfRequest;
}


/*
 * Every state-changing request goes through this helper.
 *
 * Authentication:
 *   HttpOnly cookies
 *
 * CSRF:
 *   X-CSRF-Token header + CSRF cookie
 *
 * Recovery:
 *   One fresh-CSRF retry is allowed.
 */
export async function secureFetch(
  path,
  options = {}
) {
  const method =
    String(
      options.method ||
        'GET'
    ).toUpperCase();
  const requestPath =
    typeof window !== 'undefined' &&
    window.location.pathname.startsWith('/buyer') &&
    path === '/api/orders' &&
    method === 'GET'
      ? '/api/orders?workspace=buyer'
      : path;

  const stateChanging =
    ![
      'GET',
      'HEAD',
      'OPTIONS',
    ].includes(
      method
    );

  let headers =
    new Headers(
      options.headers ||
        {}
    );

  if (
    !headers.has(
      'Accept'
    )
  ) {
    headers.set(
      'Accept',
      'application/json'
    );
  }

  if (stateChanging) {
    const csrfToken =
      await getCsrfToken();

    headers.set(
      'X-CSRF-Token',
      csrfToken
    );
  }

  const requestOptions = {
    ...options,
    method,
    headers,
    credentials:
      'include',
  };

  let response =
    await fetch(
      `${BACKEND_URL}${requestPath}`,
      requestOptions
    );

  /*
   * Recover from a stale CSRF token exactly once.
   */
  if (
    stateChanging &&
    response.status ===
      403
  ) {
    const data =
      await response
        .clone()
        .json()
        .catch(
          () => ({})
        );

    const csrfFailure =
      String(
        data.message ||
          ''
      )
        .toLowerCase()
        .includes(
          'csrf'
        );

    if (csrfFailure) {
      const freshToken =
        await getCsrfToken(
          true
        );

      headers =
        new Headers(
          headers
        );

      headers.set(
        'X-CSRF-Token',
        freshToken
      );

      response =
        await fetch(
          `${BACKEND_URL}${requestPath}`,
          {
            ...options,

            method,

            headers,

            credentials:
              'include',
          }
        );
    }
  }

  return response;
}


export function clearAuthClientState() {
  csrfTokenCache =
    null;

  csrfRequest =
    null;
}

export function clearLegacyAuthTokens() {
  localStorage.removeItem('jwt_token');
  localStorage.removeItem('token');
}

export function dashboardPathForRole(role) {
  const normalizedRole = normalizeMarketplaceRole(role);

  if (normalizedRole === 'admin') return '/admin';
  if (normalizedRole === 'buyer') return '/buyer';
  if (normalizedRole === 'seller') return '/seller';
  return '/login';
}

export function dashboardPathForUser(user) {
  if (user?.isSuperAdmin === true) return '/dashboard-choice';
  return dashboardPathForRole(user?.role);
}

export function normalizeMarketplaceRole(role) {
  const legacyRoles = {
    instructor: 'buyer',
    student: 'seller',
    tutor: 'seller',
  };
  return legacyRoles[role] || role;
}

export function cacheAuthenticatedUser(user) {
  if (!user || typeof user !== 'object') return null;

  const role = normalizeMarketplaceRole(user.role);
  const id = user.id || user._id;
  if (!id || !['admin', 'buyer', 'seller'].includes(role)) return null;

  const cachedUser = {
    id,
    _id: user._id || id,
    email: typeof user.email === 'string' ? user.email : '',
    name: typeof user.name === 'string' ? user.name : '',
    role,
    isSuperAdmin: user.isSuperAdmin === true,
  };
  for (const field of ['username', 'avatar', 'profilePicture', 'photoURL', 'image', 'bio']) {
    if (typeof user[field] === 'string') cachedUser[field] = user[field];
  }
  localStorage.setItem('user_data', JSON.stringify(cachedUser));
  localStorage.setItem('carebox_user', JSON.stringify(cachedUser));
  return cachedUser;
}