const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { createAndThrowError } = require('../helpers/error');

const createPasswordHash = async (password) => {
    try {
        console.log(password);
        const hashedPassword = await bcrypt.hash(password, 12);
        return hashedPassword;
    } catch (err) {
        createAndThrowError('Failed to create secure password.', 500);
    }
};

const verifyPasswordHash = async (password, hashedPassword) => {
    let passwordIsValid;
    try {
        passwordIsValid = await bcrypt.compare(password, hashedPassword);
        console.log(passwordIsValid, password, hashedPassword);
    } catch (err) {
        createAndThrowError('Failed to verify password.', 500);
    }
    if (!passwordIsValid) {
        createAndThrowError('Failed to verify password.', 401);
    }
};

const createToken = (userId, email) => {
    return jwt.sign(
        {
            userId: userId || 'unknown',
            email: email || 'unknown@example.com'
        },
        process.env.TOKEN_KEY,
        {
            expiresIn: '1h',
        }
    );
};

const verifyToken = (token) => {
    try {
        jwt.verify(token, process.env.TOKEN_KEY);
    } catch (err) {
        createAndThrowError('Could not verify token.', 401);
    }
};

const getHashedPassword = async (req, res, next) => {
    const rawPassword = req.params.password;
    try {
        const hashedPassword = await createPasswordHash(rawPassword);
        res.status(200).json({ hashed: hashedPassword });
    } catch (err) {
        // Convert JWT errors to a 401 so NGINX auth_request returns 401 (not 500)
        const error = new Error('Could not verify token.');
        error.code = 401;
        return next(error);
    }
};

const getToken = async (req, res, next) => {
    const password = req.body.password;
    const hashedPassword = req.body.hashedPassword;
    const userId = req.body.userId;
    const email = req.body.email;

    try {
        await verifyPasswordHash(password, hashedPassword);
    } catch (err) {
        return next(err);
    }

    const token = createToken(userId, email);

    res.status(200).json({ token });
};

const getTokenConfirmation = (req, res) => {
    const token = req.body.token;

    verifyToken(token);

    res.status(200).json({});
};

const verifyTokenFromParam = (req, res, next) => {
    const token = req.params.token;

    try {
        const decoded = jwt.verify(token, process.env.TOKEN_KEY);

        // Set headers for NGINX Gateway to forward to backend services
        res.setHeader('X-User-Id', decoded.userId || 'u1');
        res.setHeader('X-User-Email', decoded.email || 'user@example.com');

        res.status(200).json({
            message: 'Valid token.',
            uid: decoded.userId || 'u1',
            email: decoded.email || 'user@example.com'
        });
    } catch (err) {
        // Return 401 for invalid/expired tokens so NGINX auth_request returns 401
        return res.status(401).json({
            message: 'Invalid or expired token.'
        });
    }
};

exports.getHashedPassword = getHashedPassword;
exports.getToken = getToken;
exports.getTokenConfirmation = getTokenConfirmation;
exports.verifyTokenFromParam = verifyTokenFromParam;