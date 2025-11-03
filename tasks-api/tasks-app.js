const path = require('path');
const fs = require('fs');

const express = require('express');
const bodyParser = require('body-parser');

const filePath = path.join(__dirname, process.env.TASKS_FOLDER, 'tasks.txt');

const app = express();

app.use(bodyParser.json());

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Origin, X-Requested-With, Content-Type, Accept, Authorization'
  );
  res.setHeader(
    'Access-Control-Allow-Methods',
    'GET, POST, PATCH, DELETE, OPTIONS'
  );
  next();
});

// Middleware to extract user info from headers (set by NGINX Gateway)
// This is optional validation - NGINX Gateway already authenticated the request
const extractUserInfo = (req, res, next) => {
  const userId = req.headers['x-user-id'];
  const userEmail = req.headers['x-user-email'];

  if (!userId || !userEmail) {
    return res.status(401).json({
      message: 'Unauthorized: Missing user information headers.'
    });
  }

  // Attach user info to request object for use in routes
  req.user = { id: userId, email: userEmail };
  console.log(`Request from user: ${userEmail} (ID: ${userId})`);
  next();
};

app.get('/api/tasks', extractUserInfo, (req, res) => {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      console.log(err);
      return res.status(500).json({ message: 'Loading the tasks failed.' });
    }
    const strData = data.toString();
    const entries = strData.split('TASK_SPLIT');
    entries.pop(); // remove last, empty entry
    console.log(entries);
    const tasks = entries.map((json) => JSON.parse(json));
    res.status(200).json({
      message: 'Tasks loaded.',
      tasks: tasks,
      user: req.user.email
    });
  });
});

app.post('/api/tasks', extractUserInfo, (req, res) => {
  const text = req.body.text;
  const title = req.body.title;
  const task = {
    title,
    text,
    createdBy: req.user.email,
    userId: req.user.id
  };
  const jsonTask = JSON.stringify(task);
  fs.appendFile(filePath, jsonTask + 'TASK_SPLIT', (err) => {
    if (err) {
      console.log(err);
      return res.status(500).json({ message: 'Storing the task failed.' });
    }
    res.status(201).json({ message: 'Task stored.', createdTask: task });
  });
});

app.listen(8000);
