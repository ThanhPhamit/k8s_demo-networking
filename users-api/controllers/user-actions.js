const axios = require('axios');
const fs = require('fs').promises;
const path = require('path');
const { response } = require('express');
const { createAndThrowError, createError } = require('../helpers/error');

const User = require('../models/user');

// Define log file path
const LOG_DIR = process.env.LOG_DIR || '/app/users';
const LOG_FILE = path.join(LOG_DIR, 'users.log');

// Helper function to ensure log directory exists
const ensureLogDirectory = async () => {
    try {
        await fs.mkdir(LOG_DIR, { recursive: true });
    } catch (err) {
        console.error('Failed to create log directory:', err);
    }
};

// Helper function to write log
const writeLog = async (message) => {
    try {
        await ensureLogDirectory();
        const timestamp = new Date().toISOString();
        const logEntry = `[${timestamp}] ${message}\n`;
        await fs.appendFile(LOG_FILE, logEntry, 'utf8');
        console.log('Log written:', logEntry.trim());
    } catch (err) {
        console.error('Failed to write log:', err);
    }
};

const validateCredentials = (email, password) => {
    if (
        !email ||
        email.trim().length === 0 ||
        !email.includes('@') ||
        !password ||
        password.trim().length < 7
    ) {
        createAndThrowError('Invalid email or password.', 422);
    }
};

const checkUserExistence = async (email) => {
    let existingUser;
    try {
        existingUser = await User.findOne({ email: email });
    } catch (err) {
        createAndThrowError('Failed to create user.', 500);
    }

    if (existingUser) {
        createAndThrowError('Failed to create user.', 422);
    }
};

const getHashedPassword = async (password) => {
    try {
        const response = await axios.get(
            `http://${process.env.AUTH_ADDRESS}/hashed-pw/${password}`
        );
        return response.data.hashed;
    } catch (err) {
        const code = (err.response && err.response.status) || 500;
        createAndThrowError(err.message || 'Failed to create user.', code);
    }
};

const getTokenForUser = async (password, hashedPassword, userId, email) => {
    console.log(password, hashedPassword);
    try {
        const response = await axios.post(
            `http://${process.env.AUTH_ADDRESS}/token`,
            {
                password: password,
                hashedPassword: hashedPassword,
                userId: userId,
                email: email,
            }
        );
        return response.data.token;
    } catch (err) {
        const code = (err.response && err.response.status) || 500;
        createAndThrowError(err.message || 'Failed to verify user.', code);
    }
};

const createUser = async (req, res, next) => {
    const email = req.body.email;
    const password = req.body.password;

    try {
        validateCredentials(email, password);
    } catch (err) {
        return next(err);
    }

    try {
        await checkUserExistence(email);
    } catch (err) {
        return next(err);
    }

    let hashedPassword;
    try {
        hashedPassword = await getHashedPassword(password);
    } catch (err) {
        return next(err);
    }

    console.log(hashedPassword);

    const newUser = new User({
        email: email,
        password: hashedPassword,
    });

    let savedUser;
    try {
        savedUser = await newUser.save();
        // Write log when user is created successfully
        await writeLog(`User created: ${email} (ID: ${savedUser.id})`);
    } catch (err) {
        const error = createError(err.message || 'Failed to create user.', 500);
        await writeLog(`Failed to create user: ${email} - Error: ${err.message}`);
        return next(error);
    }

    res
        .status(201)
        .json({ message: 'User created.', user: savedUser.toObject() });
};

const verifyUser = async (req, res, next) => {
    const email = req.body.email;
    const password = req.body.password;

    try {
        validateCredentials(email, password);
    } catch (err) {
        return next(err);
    }

    let existingUser;
    try {
        existingUser = await User.findOne({ email: email });
    } catch (err) {
        const error = createError(
            err.message || 'Failed to find and verify user.',
            500
        );
        return next(error);
    }

    if (!existingUser) {
        const error = createError(
            'Failed to find and verify user for provided credentials.',
            422
        );
        return next(error);
    }

    try {
        console.log(password, existingUser);
        const token = await getTokenForUser(
            password,
            existingUser.password,
            existingUser.id,
            existingUser.email
        );
        await writeLog(`User logged in: ${email}`);
        res.status(200).json({ token: token, userId: existingUser.id });
    } catch (err) {
        await writeLog(`Failed login attempt: ${email}`);
        next(err);
    }
};

// New function to get logs
const getLogs = async (req, res, next) => {
    try {
        // Get user info from headers (set by NGINX Gateway after authentication)
        const userId = req.headers['x-user-id'];
        const userEmail = req.headers['x-user-email'];

        if (!userId || !userEmail) {
            const error = createError(
                'Unauthorized: Missing user information.',
                401
            );
            return next(error);
        }

        console.log(`User ${userEmail} (${userId}) requesting logs`);

        const limit = parseInt(req.query.limit) || 100; // Default to last 100 lines

        // Check if log file exists
        try {
            await fs.access(LOG_FILE);
        } catch (err) {
            return res.status(200).json({
                logs: [],
                message: 'No logs available yet.',
                requestedBy: userEmail
            });
        }

        // Read log file
        const logContent = await fs.readFile(LOG_FILE, 'utf8');
        const logLines = logContent.split('\n').filter(line => line.trim() !== '');

        // Get last N lines
        const recentLogs = logLines.slice(-limit);

        res.status(200).json({
            logs: recentLogs,
            total: logLines.length,
            showing: recentLogs.length,
            requestedBy: userEmail
        });
    } catch (err) {
        const error = createError(
            err.message || 'Failed to read logs.',
            500
        );
        return next(error);
    }
};

exports.createUser = createUser;
exports.verifyUser = verifyUser;
exports.getLogs = getLogs;
