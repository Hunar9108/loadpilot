import mongoose from 'mongoose';

let dbStatus = {
  connected: false,
  uri: '',
  dbName: 'loadpilot',
  error: null
};

export async function connectDB(uri) {
  dbStatus.uri = uri;
  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 2500
    });

    dbStatus = {
      connected: true,
      uri,
      dbName: mongoose.connection.name || 'loadpilot',
      error: null
    };

    mongoose.connection.on('disconnected', () => {
      dbStatus.connected = false;
    });

    mongoose.connection.on('reconnected', () => {
      dbStatus.connected = true;
      dbStatus.error = null;
    });

    console.log(`✅ [MongoDB] Connected to database: ${dbStatus.dbName} (${uri})`);
    return true;
  } catch (err) {
    dbStatus = {
      connected: false,
      uri,
      dbName: 'loadpilot',
      error: err.message
    };
    console.warn(`⚠️  [MongoDB] Connection unavailable (${err.message}). Running in In-Memory fallback mode.`);
    return false;
  }
}

export async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    dbStatus.connected = false;
  }
}

export function isDBConnected() {
  return mongoose.connection.readyState === 1;
}

export function getDBStatus() {
  return {
    connected: isDBConnected(),
    dbName: dbStatus.dbName,
    error: isDBConnected() ? null : dbStatus.error
  };
}
