# Backend tests

Run the backend unit and integration suite from the `backend` directory:

```sh
npm test
```

The test runner resolves a test-only `mongod` binary through `mongodb-memory-server-core` (MongoDB 7.0.14 by default; override with `HUDUMA_TEST_MONGODB_VERSION`). On first use, the binary may be downloaded to the local package cache.

The promotion and review integration tests start their own single-node replica sets on dynamically selected loopback ports. Each process uses a unique database name and an `os.tmpdir()` data directory; the application server receives only that temporary MongoDB URI. The test cleanup stops the API and MongoDB processes, disconnects clients, removes the temporary directory, and asserts that it is gone. The tests do not use the development or production `MONGO_URI`.
