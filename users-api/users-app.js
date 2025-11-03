const express = require('express');
const bodyParser = require('body-parser');
const mongoose = require('mongoose');

const userRoutes = require('./routes/user-routes');

const app = express();

app.use(bodyParser.json());

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  next();
});

// Mount routes with /api prefix for Ingress
app.use('/api', userRoutes);

app.use((err, req, res, next) => {
  let code = 500;
  let message = 'Something went wrong.';
  if (err.code) {
    code = err.code;
  }

  if (err.message) {
    message = err.message;
  }
  res.status(code).json({ message: message });
});

console.log('🔄 Connecting to MongoDB...');
mongoose.connect(
  process.env.MONGODB_CONNECTION_URI,
  {
    useNewUrlParser: true,
    useUnifiedTopology: true
  },
  (err) => {
    if (err) {
      console.error('❌ FAILED TO CONNECT TO MONGODB!');
      console.error('Error details:', err.message);
      console.error('Error code:', err.code);
      console.error('MongoDB URI:', process.env.MONGODB_CONNECTION_URI ? 'Configured' : 'NOT SET');
      console.error('\n💡 Common issues:');
      console.error('  - Check MongoDB Atlas Network Access (IP Whitelist)');
      console.error('  - Verify credentials are correct');
      console.error('  - Ensure cluster is running');
      process.exit(1);
    } else {
      console.log('✅ Connected to MongoDB successfully!');
      console.log('🚀 Starting server on port 8080...');
      app.listen(8080, () => {
        console.log('✅ Server is listening on port 8080');
      });
    }
  }
);
