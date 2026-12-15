// frontend/src/Auth/NotificationBell.jsx

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

import { secureFetch } from './authApi';


const POLL_INTERVAL_MS = 20 * 1000;


export default function NotificationBell({
  onSelectUser,
}) {
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);

  const rootRef = useRef(null);
  const mountedRef = useRef(true);


  /* =========================================================
     FETCH
     ========================================================= */

  const fetchNotifications = useCallback(async () => {
    try {
      const response = await secureFetch(
        '/api/notifications?limit=30',
        { method: 'GET' }
      );

      if (!response.ok) return;

      const data = await response
        .json()
        .catch(() => ({}));

      if (!mountedRef.current) return;

      const entries = Array.isArray(data.notifications)
        ? data.notifications
        : Array.isArray(data.data)
          ? data.data
          : [];
      setNotifications(entries.map((notification) => ({
        ...notification,
        id: notification.id || notification._id,
      })));

      setUnreadCount(
        Number.isFinite(data.unreadCount)
          ? data.unreadCount
          : entries.filter((notification) => !notification.read).length
      );
    } catch (error) {
      console.debug(
        '[NotificationBell] fetch failed:',
        error.message
      );
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, []);


  /* =========================================================
     POLLING + UNMOUNT CLEANUP
     ========================================================= */

  useEffect(() => {
    mountedRef.current = true;

    const initialFetch = window.setTimeout(
      fetchNotifications,
      0
    );

    const timer = window.setInterval(
      fetchNotifications,
      POLL_INTERVAL_MS
    );

    return () => {
      mountedRef.current = false;
      window.clearTimeout(initialFetch);
      window.clearInterval(timer);
    };
  }, [fetchNotifications]);


  /* =========================================================
     CLICK-OUTSIDE CLOSE
     ========================================================= */

  useEffect(() => {
    if (!open) return;

    const handleClick = (event) => {
      if (
        rootRef.current &&
        !rootRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClick);

    return () => {
      document.removeEventListener(
        'mousedown',
        handleClick
      );
    };
  }, [open]);


  /* =========================================================
     ACTIONS
     ========================================================= */

  const markRead = async (id) => {
    try {
      await secureFetch(
        `/api/notifications/${id}/read`,
        { method: 'PATCH' }
      );

      setNotifications((previous) =>
        previous.map((n) =>
          n.id === id ? { ...n, read: true } : n
        )
      );

      setUnreadCount((previous) =>
        Math.max(0, previous - 1)
      );
    } catch (error) {
      console.debug(
        '[NotificationBell] mark read failed:',
        error.message
      );
    }
  };


  const markAllRead = async () => {
    try {
      await secureFetch(
        '/api/notifications/read-all',
        { method: 'PATCH' }
      );

      setNotifications((previous) =>
        previous.map((n) => ({ ...n, read: true }))
      );

      setUnreadCount(0);
    } catch (error) {
      console.debug(
        '[NotificationBell] mark all read failed:',
        error.message
      );
    }
  };


  const handleNotificationClick = async (n) => {
    if (!n.read) {
      await markRead(n.id);
    }

    if (
      typeof onSelectUser === 'function' &&
      n.relatedUser?.id
    ) {
      onSelectUser(n.relatedUser);
    }

    setOpen(false);
  };


  /* =========================================================
     RENDER
     ========================================================= */

  return (
    <div
      ref={rootRef}
      style={{
        position: 'relative',
        display: 'inline-block',
      }}
    >
      <button
        type="button"
        aria-label="Notifications"
        onClick={() => setOpen((v) => !v)}
        style={{
          position: 'relative',
          width: 40,
          height: 40,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--market-surface)',
          border: '1px solid var(--market-border)',
          borderRadius: 10,
          cursor: 'pointer',
          color: 'var(--market-purple-deep)',
        }}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>

        {unreadCount > 0 && (
          <span
            style={{
              position: 'absolute',
              top: -4,
              right: -4,
              minWidth: 18,
              height: 18,
              padding: '0 5px',
              background: 'var(--market-purple-deep)',
              color: 'var(--market-surface)',
              fontSize: 11,
              fontWeight: 700,
              borderRadius: 999,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              lineHeight: 1,
            }}
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          style={{
            position: 'absolute',
            top: 48,
            right: 0,
            width: 380,
            maxWidth: 'calc(100vw - 32px)',
            maxHeight: 480,
            overflowY: 'auto',
            background: 'var(--market-surface)',
            border: '1px solid var(--market-border)',
            borderRadius: 12,
            boxShadow:
              'var(--market-shadow)',
            zIndex: 50,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 16px',
              borderBottom: '1px solid var(--market-border)',
            }}
          >
            <strong
              style={{
                fontSize: 14,
                color: 'var(--market-purple-deep)',
              }}
            >
              Notifications
            </strong>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--market-purple)',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                Mark all as read
              </button>
            )}
          </div>

          {loading ? (
            <div
              style={{
                padding: 20,
                textAlign: 'center',
                color: 'var(--market-muted)',
                fontSize: 13,
              }}
            >
              Loading…
            </div>
          ) : notifications.length === 0 ? (
            <div
              style={{
                padding: 24,
                textAlign: 'center',
                color: 'var(--market-muted)',
                fontSize: 13,
              }}
            >
              No notifications yet.
            </div>
          ) : (
            <ul
              style={{
                listStyle: 'none',
                margin: 0,
                padding: 0,
              }}
            >
              {notifications.map((n) => (
                <li
                  key={n.id}
                  onClick={() => handleNotificationClick(n)}
                  style={{
                    padding: '12px 16px',
                    borderBottom: '1px solid var(--market-border)',
                    cursor: 'pointer',
                    background: n.read
                      ? 'var(--market-surface)'
                      : 'var(--market-purple-soft)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <strong
                      style={{
                        fontSize: 13,
                        color: 'var(--market-purple-deep)',
                      }}
                    >
                      {n.title}
                    </strong>

                    {!n.read && (
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          background: 'var(--market-purple)',
                          borderRadius: '50%',
                          flexShrink: 0,
                        }}
                      />
                    )}
                  </div>

                  <p
                    style={{
                      margin: '4px 0 0',
                      fontSize: 12.5,
                      color: 'var(--market-purple-deep)',
                      lineHeight: 1.45,
                    }}
                  >
                    {n.message}
                  </p>

                  <div
                    style={{
                      marginTop: 6,
                      fontSize: 11,
                      color: 'var(--market-muted)',
                    }}
                  >
                    {new Date(n.createdAt).toLocaleString()}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}