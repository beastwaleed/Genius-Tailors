const { GoogleGenerativeAI } = require('@google/generative-ai');
const { OAuth2Client } = require('google-auth-library');
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');
const axios = require('axios');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const connectDB = require('../src/config/db');

// Import Models
const User = require('../src/models/User');
const Service = require('../src/models/Service');
const MeasurementProfile = require('../src/models/MeasurementProfile');
const Order = require('../src/models/Order');
const LoyaltyRecord = require('../src/models/LoyaltyRecord');
const SeasonConfig = require('../src/models/SeasonConfig');
const Fabric = require('../src/models/Fabric');
const Promo = require('../src/models/Promo');
const AbandonedCart = require('../src/models/AbandonedCart');
const Blog = require('../src/models/Blog');
const RewardRequest = require('../src/models/RewardRequest');
const Popup = require('../src/models/Popup');
const Portfolio = require('../src/models/Portfolio');
const RetargetingCampaign = require('../src/models/RetargetingCampaign');

// Import Middleware
const { protect, admin } = require('../src/middlewares/authMiddleware');
const { upload } = require('../src/config/upload');
const { sendStatusUpdateEmail, sendPasswordResetEmail, sendOrderConfirmationEmail, sendContactEmail, sendAdminNewOrderNotification, sendAccountCreationEmail, sendWelcomeEmail, sendPromoEmail, sendAdminAbandonedCartEmail, sendNewBlogEmail } = require('../src/config/email');
const { initWhatsApp, resetWhatsApp, sendWhatsappOrderConfirmation, sendWhatsappStatusUpdate, sendWhatsappAccountCreation, sendWelcomeWhatsapp, sendPromoWhatsapp, sendRecoveryWhatsapp, sendAdminAbandonedCartWhatsapp, sendAdminNewOrderWhatsapp, sendWhatsappPasswordReset, sendNewBlogWhatsapp, getWhatsAppQR } = require('../src/config/whatsapp');
const postexService = require('../src/services/postexService');

const app = express();

// Middleware
const allowedOrigins = [
  'https://geniustailors.com',
  'https://www.geniustailors.com',
  'http://localhost:5173',
  'http://localhost:3000'
];

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes(origin) || origin.endsWith('.geniustailors.com')) {
      return callback(null, true);
    }
    return callback(null, true);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin']
}));

// Explicit preflight handler for all routes
app.use((req, res, next) => {
  if (req.method === 'OPTIONS') {
    res.header('Access-Control-Allow-Origin', req.headers.origin || '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Accept, Origin');
    res.header('Access-Control-Allow-Credentials', 'true');
    return res.sendStatus(200);
  }
  next();
});

app.use(express.json());

// Serve uploaded images statically
app.use('/uploads', express.static(path.join(__dirname, '../public/uploads')));

// --- GOOGLE REVIEWS ---
app.get('/api/reviews', async (req, res) => {
  try {
    const apiKey = process.env.GOOGLE_PLACES_API_KEY;
    const placeId = process.env.GOOGLE_PLACE_ID;

    if (!apiKey || !placeId) {
      return res.status(500).json({ error: 'Google API Key or Place ID missing in .env' });
    }

    const response = await axios.get(`https://maps.googleapis.com/maps/api/place/details/json`, {
      params: {
        place_id: placeId,
        fields: 'name,rating,reviews,user_ratings_total',
        key: apiKey,
        reviews_sort: 'newest'
      }
    });

    if (response.data.status === 'OK') {
      res.json(response.data.result);
    } else {
      res.status(400).json({ error: response.data.error_message || 'Failed to fetch reviews' });
    }
  } catch (error) {
    console.error('Error fetching reviews:', error.message);
    res.status(500).json({ error: 'Server error fetching reviews' });
  }
});

// Public Order Tracking Route
app.get('/api/orders/track/:id', async (req, res) => {
  try {
    const trackingId = req.params.id.trim();
    const isObjectId = /^[0-9a-fA-F]{24}$/.test(trackingId);
    
    const query = isObjectId 
      ? { _id: trackingId } 
      : { orderNumber: new RegExp('^' + trackingId + '$', 'i') };

    const order = await Order.findOne(query).populate('customer', 'name');
    if (!order) return res.status(404).json({ message: 'Order not found' });
    
    let trackingHistory = [];
    if (order.trackingNumber) {
      try {
        const trackRes = await postexService.trackBulkOrders([order.trackingNumber]);
        if (trackRes && trackRes.dist && trackRes.dist.length > 0) {
          const trackingData = trackRes.dist[0].trackingResponse || {};
          trackingHistory = trackingData.transactionStatusHistory || [];
        }
      } catch (err) {
        console.error('Failed to fetch PostEx tracking for public view:', err.message);
      }
    }

    // Return only non-sensitive data
    res.json({
      orderNumber: order.orderNumber || order._id,
      serviceName: order.serviceName,
      status: order.status,
      estimatedDelivery: order.estimatedDelivery,
      trackingNumber: order.trackingNumber,
      trackingHistory: trackingHistory,
      createdAt: order.createdAt,
      customerName: order.customer ? order.customer.name.split(' ')[0] : 'Customer' // Only first name
    });
  } catch (error) {
    // If id is invalid object id, it throws. Handle gracefully.
    res.status(404).json({ message: 'Order not found' });
  }
});

// TEST EMAIL ROUTE
app.get('/api/test-email', async (req, res) => {
  try {
    const { sendTestEmail } = require('../src/config/email');
    if (process.env.RESEND_API_KEY) {
      const { Resend } = require('resend');
      const resend = new Resend(process.env.RESEND_API_KEY.trim());
      const fromEmail = process.env.RESEND_FROM_EMAIL || 'info@geniustailors.com';
      const { data, error } = await resend.emails.send({
        from: `Genius Tailors <${fromEmail}>`,
        to: process.env.EMAIL_USER || 'geniustailors110@gmail.com',
        subject: 'Test Email via Resend API',
        html: '<p>This is a test email sent using the Resend HTTP API!</p>'
      });
      if (error) throw new Error(error.message);
      res.json({ success: true, method: 'Resend API', data });
    } else {
      const nodemailer = require('nodemailer');
      const safePass = process.env.EMAIL_APP_PASSWORD ? process.env.EMAIL_APP_PASSWORD.replace(/['"]/g, '').trim() : 'ccscwamdquwizimb';
      const safeUser = process.env.EMAIL_USER ? process.env.EMAIL_USER.replace(/['"]/g, '').trim() : 'geniustailors110@gmail.com';

      const transporter = nodemailer.createTransport({
        host: 'smtp.gmail.com',
        port: 587,
        secure: false,
        requireTLS: true,
        auth: {
          user: safeUser,
          pass: safePass
        },
        tls: { rejectUnauthorized: false }
      });
      
      await transporter.verify();
      const info = await transporter.sendMail({
        from: safeUser,
        to: safeUser,
        subject: 'Test Email Route (SMTP)',
        text: 'This is a test email via SMTP.'
      });
      
      res.json({ success: true, method: 'Nodemailer SMTP', info, envUser: safeUser, passLength: safePass.length });
    }
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      error: error.message, 
      envUser: process.env.EMAIL_USER,
      passLength: process.env.EMAIL_APP_PASSWORD ? process.env.EMAIL_APP_PASSWORD.length : 0 
    });
  }
});

// Ensure MongoDB is connected for Vercel Serverless Functions
app.use(async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (error) {
    res.status(500).json({ success: false, message: 'Database connection failed' });
  }
});

// Base Route for Vercel Health Check
app.get('/', (req, res) => {
  res.send('Genius Tailors API is successfully running on Vercel!');
});

// API Status Endpoint
app.get('/api/whatsapp/status', (req, res) => {
  res.json(getWhatsAppQR());
});

// View & Manage WhatsApp QR Code route (Paused & Static QR Display + Diagnostic Logs)
app.get('/whatsapp/qr', (req, res) => {
  const { qr, isConnected, logs } = getWhatsAppQR();

  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Scan WhatsApp QR Code</title>
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <style>
        body { font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; text-align: center; padding: 30px 15px; background: #f8fafc; color: #0f172a; }
        .card { background: white; max-width: 520px; margin: auto; padding: 2rem 1.5rem; border-radius: 16px; box-shadow: 0 10px 25px -5px rgba(0,0,0,0.08); border: 1px solid #e2e8f0; }
        .qr-box { background: #f1f5f9; min-height: 260px; display: flex; align-items: center; justify-content: center; border-radius: 12px; margin: 15px 0; border: 2px dashed #cbd5e1; position: relative; }
        img { border-radius: 8px; background: white; padding: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.05); }
        .btn { background: #2563eb; color: white; border: none; padding: 10px 18px; border-radius: 8px; text-decoration: none; font-weight: 600; font-size: 0.85rem; display: inline-block; cursor: pointer; transition: background 0.2s; }
        .btn:hover { background: #1d4ed8; }
        .btn-danger { background: #ef4444; }
        .btn-danger:hover { background: #dc2626; }
        .spinner { border: 4px solid #cbd5e1; border-top: 4px solid #2563eb; border-radius: 50%; width: 36px; height: 36px; animation: spin 0.9s linear infinite; margin: 0 auto 10px auto; }
        @keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
        .log-box { margin-top: 1.5rem; text-align: left; background: #0f172a; color: #38bdf8; padding: 0.85rem; border-radius: 8px; font-family: monospace; font-size: 0.725rem; max-height: 160px; overflow-y: auto; }
      </style>
    </head>
    <body>
      <div class="card">
        <h2 style="margin-top: 0; color: #0f172a;">📱 Link WhatsApp Device</h2>
        
        <div id="status-container">
          <div class="qr-box" id="qr-box">
            ${isConnected ? `
              <div style="padding: 2rem;">
                <h3 style="color: #16a34a; margin: 0;">✅ WhatsApp Connected!</h3>
                <p style="color: #475569; margin-top: 0.5rem;">Your WhatsApp bot is active and ready to send notifications.</p>
              </div>
            ` : qr ? `
              <img src="https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(qr)}" alt="WhatsApp QR Code" />
            ` : `
              <div>
                <div class="spinner"></div>
                <p style="color: #475569; font-weight: 600;">Connecting & Generating QR...</p>
              </div>
            `}
          </div>
          <p id="instruction" style="color: #64748b; font-size: 0.875rem; margin-bottom: 1rem; line-height: 1.5;">
            ${isConnected ? 'Connected to WhatsApp successfully!' : qr ? '<strong>Scan this QR code:</strong> Open WhatsApp on phone → Settings / Menu → <strong>Linked Devices</strong> → Tap <strong>Link a Device</strong>.' : 'Please wait a moment while WhatsApp initializes...'}
          </p>
        </div>

        <div style="display: flex; gap: 10px; justify-content: center; flex-wrap: wrap;">
          <button class="btn" onclick="checkStatus()">🔄 Refresh Status</button>
          <a href="/whatsapp/reset" class="btn btn-danger" onclick="return confirm('Reset WhatsApp session and generate a new QR?')">🔴 Reset & New QR</a>
        </div>

        <!-- Live Diagnostics Log Box -->
        <div class="log-box">
          <div style="color: #94a3b8; font-weight: bold; margin-bottom: 0.4rem; border-bottom: 1px solid #334155; padding-bottom: 0.2rem;">📋 Live Diagnostic Logs:</div>
          <div id="log-lines">
            ${(logs || []).map(l => `<div>${l}</div>`).join('') || '<div>Waiting for initialization logs...</div>'}
          </div>
        </div>
      </div>

      <script>
        let currentDisplayedQR = '${qr || ''}';

        async function checkStatus() {
          try {
            const res = await fetch('/api/whatsapp/status');
            if (!res.ok) {
              const statusText = document.getElementById('instruction');
              if (statusText) statusText.innerHTML = '<span style="color: #d97706; font-weight: bold;">⏳ Server initializing... Retrying status check...</span>';
              return;
            }
            const data = await res.json();

            const qrBox = document.getElementById('qr-box');
            const instruction = document.getElementById('instruction');
            const logLines = document.getElementById('log-lines');

            if (logLines && data.logs && Array.isArray(data.logs)) {
              logLines.innerHTML = data.logs.map(l => '<div>' + l + '</div>').join('');
            }

            if (data.isConnected) {
              qrBox.innerHTML = '<div style="padding: 2rem;"><h3 style="color: #16a34a; margin: 0;">✅ WhatsApp Connected!</h3><p style="color: #475569; margin-top: 0.5rem;">Your WhatsApp bot is active and ready to send notifications.</p></div>';
              instruction.innerHTML = 'Connected to WhatsApp successfully!';
              return;
            }

            if (data.qr && data.qr !== currentDisplayedQR) {
              currentDisplayedQR = data.qr;
              const qrImgUrl = \`https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=\${encodeURIComponent(data.qr)}\`;
              qrBox.innerHTML = \`<img src="\${qrImgUrl}" alt="WhatsApp QR Code" />\`;
              instruction.innerHTML = '🟢 <strong style="color: #16a34a;">Live Active QR Code:</strong> Open WhatsApp on phone → Settings / Menu → <strong>Linked Devices</strong> → Tap <strong>Link a Device</strong>.';
            }
          } catch (err) {
            console.error('Status check error:', err);
          }
        }

        setInterval(checkStatus, 2000);
      </script>
    </body>
    </html>
  `);
});

// Force Reset WhatsApp Auth Session Route
app.get('/whatsapp/reset', async (req, res) => {
  const result = await resetWhatsApp();
  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
      <meta http-equiv="refresh" content="2;url=/whatsapp/qr">
      <title>Resetting WhatsApp...</title>
      <style>
        body { font-family: sans-serif; text-align: center; padding: 50px; background: #f8fafc; }
        .card { background: white; max-width: 450px; margin: auto; padding: 2rem; border-radius: 12px; box-shadow: 0 4px 15px rgba(0,0,0,0.08); }
      </style>
    </head>
    <body>
      <div class="card">
        <h2 style="color: #2563eb;">🔄 Resetting Session...</h2>
        <p>Cleared old authentication data. Redirecting to QR code in 2 seconds...</p>
        <p><a href="/whatsapp/qr" style="color: #2563eb; font-weight: bold;">Click here if not redirected</a></p>
      </div>
    </body>
    </html>
  `);
});

// ==========================================
// HELPER FUNCTIONS
// ==========================================

// Generate JWT token (2 day expiry)
const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: '2d' });
};

/**
 * Automatically upgrades a user's membership level based on their total loyalty points.
 * Thresholds (per PDF §13):
 *   Bronze  : 0   – 499  points
 *   Silver  : 500 – 1499 points
 *   Gold    : 1500+       points
 * Returns the new level (or the same level if unchanged).
 */
const upgradeMembership = (points) => {
  if (points >= 1500) return 'Gold';
  if (points >= 500) return 'Silver';
  return 'Bronze';
};


// ==========================================
// 1. AUTHENTICATION ROUTES (Register & Login)
// ==========================================

// Register a new customer
app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password, phone, street, city, country } = req.body;

    if (!name || !email || !password || !phone || !street || !city || !country) {
      return res.status(400).json({ message: 'All fields are required for registration' });
    }

    if (country.trim().toLowerCase() !== 'pakistan') {
      return res.status(400).json({ message: 'We currently only operate and deliver within Pakistan. Please enter Pakistan as your country.' });
    }

    const emailExists = await User.findOne({ email });
    if (emailExists) {
      return res.status(400).json({ message: 'An account with this email address already exists.' });
    }

    const phoneExists = await User.findOne({ phone });
    if (phoneExists) {
      return res.status(400).json({ message: 'An account with this WhatsApp number already exists.' });
    }

    // Hash the password for security
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const user = await User.create({
      name,
      email,
      password: hashedPassword,
      phone,
      location: { street, city, country }
    });

    try {
      await sendWelcomeEmail(user.email, user.name);
      console.log('Welcome email sent to:', user.email);
    } catch (err) {
      console.error('Welcome email failed:', err.message);
    }

    if (user.phone) {
      try {
        await sendWelcomeWhatsapp(user.phone, user.name);
        console.log('Welcome whatsapp sent to:', user.phone);
      } catch (err) {
        console.error('Welcome whatsapp failed:', err.message);
      }
    }

    res.status(201).json({
      _id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone,
      location: user.location,
      loyaltyPoints: user.loyaltyPoints,
      membershipLevel: user.membershipLevel,
      token: generateToken(user._id)
    });
  } catch (error) {
    res.status(500).json({ message: 'Registration failed', error: error.message });
  }
});

// Login user (Customer or Admin)
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required' });
    }

    const user = await User.findOne({ email }).lean();

    if (user && (await bcrypt.compare(password, user.password))) {
      res.json({
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        loyaltyPoints: user.loyaltyPoints,
        membershipLevel: user.membershipLevel,
        token: generateToken(user._id)
      });
    } else {
      res.status(401).json({ message: 'Invalid email or password' });
    }
  } catch (error) {
    res.status(500).json({ message: 'Login failed', error: error.message });
  }
});

// Google OAuth Sign-In & Sign-Up
app.post('/api/auth/google', async (req, res) => {
  try {
    const { credential } = req.body;
    if (!credential) {
      return res.status(400).json({ message: 'Google credential token is required' });
    }

    const clientId = process.env.GOOGLE_CLIENT_ID || '1041139294066-7e1g0d901m8gkn1vbu03katn5hu72auj.apps.googleusercontent.com';
    const client = new OAuth2Client(clientId);

    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience: clientId
    });

    const payload = ticket.getPayload();
    if (!payload || !payload.email) {
      return res.status(400).json({ message: 'Unable to retrieve verified email from Google.' });
    }

    const { email, name, sub: googleId, picture } = payload;
    const normalizedEmail = email.toLowerCase().trim();

    // Check if user already exists by googleId or email
    let user = await User.findOne({
      $or: [{ googleId }, { email: normalizedEmail }]
    });

    let isNewUser = false;

    if (user) {
      let updated = false;
      if (!user.googleId) {
        user.googleId = googleId;
        updated = true;
      }
      if (!user.avatar && picture) {
        user.avatar = picture;
        updated = true;
      }
      if (updated) {
        await user.save();
      }
    } else {
      isNewUser = true;
      user = await User.create({
        name: name || 'Google Customer',
        email: normalizedEmail,
        googleId,
        authProvider: 'google',
        avatar: picture || null,
        role: 'Customer',
        location: { country: 'Pakistan' }
      });

      // Send welcome email asynchronously
      try {
        await sendWelcomeEmail(user.email, user.name);
      } catch (err) {
        console.error('Welcome email failed:', err.message);
      }
    }

    res.status(isNewUser ? 201 : 200).json({
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone || '',
      location: user.location || { country: 'Pakistan' },
      loyaltyPoints: user.loyaltyPoints || 0,
      membershipLevel: user.membershipLevel || 'Bronze',
      avatar: user.avatar || picture || null,
      authProvider: user.authProvider || 'google',
      token: generateToken(user._id)
    });
  } catch (error) {
    console.error('Google Auth Error:', error);
    res.status(401).json({ message: 'Google authentication failed', error: error.message });
  }
});


// ==========================================
// 2. USER PROFILE ROUTES (Customer Dashboard)
// ==========================================

// Get current logged-in user's profile
app.get('/api/profile', protect, async (req, res) => {
  try {
    // req.user is already set by the protect middleware (without password)
    const user = await User.findById(req.user._id).select('-password -adminNotes').lean();
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    res.json(user);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch profile', error: error.message });
  }
});

// Update current logged-in user's profile (name, email, password)
app.put('/api/profile', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Only update fields that were actually sent in the request
    if (req.body.name) user.name = req.body.name;
    if (req.body.email) user.email = req.body.email;
    if (req.body.phone !== undefined) user.phone = req.body.phone;
    if (req.body.address !== undefined) {
      if (!user.location) user.location = {};
      user.location.street = req.body.address;
    }

    // If the user wants to change their password, hash the new one
    if (req.body.password) {
      const salt = await bcrypt.genSalt(10);
      user.password = await bcrypt.hash(req.body.password, salt);
    }

    const updatedUser = await user.save();

    res.json({
      _id: updatedUser.id,
      name: updatedUser.name,
      email: updatedUser.email,
      phone: updatedUser.phone,
      location: updatedUser.location,
      role: updatedUser.role,
      loyaltyPoints: updatedUser.loyaltyPoints,
      membershipLevel: updatedUser.membershipLevel,
      token: generateToken(updatedUser._id) // Issue a fresh token in case email changed
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to update profile', error: error.message });
  }
});


// ==========================================
// 3. SERVICE ROUTES (Garment Catalog)
// ==========================================

// Get all active services (Public)
app.get('/api/services', async (req, res) => {
  try {
    let services = await Service.find({ isActive: true });
    
    // Auto-seed missing core catalog services if not yet present in DB
    const existingNames = new Set((services || []).map(s => s.name?.toLowerCase().trim()));
    const missing = [];
    if (!existingNames.has('custom gurkha pants stitching') && !existingNames.has('gurkha pants')) {
      missing.push({
        name: 'Custom Gurkha Pants Stitching',
        description: 'Elevate your wardrobe with expertly tailored Gurkha Pants by Genius Tailors. Signature high-waisted design, adjustable side buckles, and sharp front pleats.',
        basePrice: 3200,
        customizations: {
          collarStyles: [],
          sleeveStyles: [],
          frontStyles: [],
          bottomStyles: ['The Heritage Gurkha Pants', 'The Royale Gurkha Pants']
        },
        isActive: true
      });
    }
    if (!existingNames.has('shirt')) {
      missing.push({
        name: 'Shirt',
        description: 'A perfectly tailored bespoke dress shirt for a crisp, professional look.',
        basePrice: 1200,
        customizations: {
          collarStyles: ['Normal Style', 'Arrow Collar'],
          sleeveStyles: ['Square Cuff', 'Double Cuff'],
          frontStyles: ['1 Pocket', 'No Pocket'],
          bottomStyles: ['Round Bottom', 'Square with Side Chalk']
        },
        isActive: true
      });
    }

    if (missing.length > 0) {
      await Service.insertMany(missing);
      services = await Service.find({ isActive: true });
    }

    res.json(services);
  } catch (error) {
    res.status(500).json({ message: 'Server error fetching services', error: error.message });
  }
});

// Create a new service (Admin Only)
app.post('/api/services', protect, admin, async (req, res) => {
  try {
    const service = new Service(req.body);
    const createdService = await service.save();
    res.status(201).json(createdService);
  } catch (error) {
    res.status(400).json({ message: 'Invalid service data', error: error.message });
  }
});

// Update a service (Admin Only) — e.g., change price or customization options
app.put('/api/services/:id', protect, admin, async (req, res) => {
  try {
    const service = await Service.findById(req.params.id);
    if (!service) {
      return res.status(404).json({ message: 'Service not found' });
    }

    // Merge updated fields
    Object.assign(service, req.body);
    const updatedService = await service.save();
    res.json(updatedService);
  } catch (error) {
    res.status(400).json({ message: 'Failed to update service', error: error.message });
  }
});

// Deactivate/delete a service (Admin Only) — soft delete by setting isActive: false
app.delete('/api/services/:id', protect, admin, async (req, res) => {
  try {
    const service = await Service.findById(req.params.id);
    if (!service) {
      return res.status(404).json({ message: 'Service not found' });
    }

    // Soft delete: mark as inactive instead of permanently removing
    service.isActive = false;
    await service.save();
    res.json({ message: 'Service deactivated successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to deactivate service', error: error.message });
  }
});


// ==========================================
// 4. MEASUREMENT PROFILE ROUTES
// ==========================================

// Create a new measurement profile (Customer)
app.post('/api/measurements', protect, async (req, res) => {
  try {
    const { profileName, measurements } = req.body;

    if (!profileName || !measurements) {
      return res.status(400).json({ message: 'Profile name and measurements are required' });
    }

    const profile = new MeasurementProfile({
      customer: req.user._id,
      profileName,
      measurements
    });

    const createdProfile = await profile.save();
    res.status(201).json(createdProfile);
  } catch (error) {
    res.status(400).json({ message: 'Invalid measurement data', error: error.message });
  }
});

// Get all measurement profiles for the logged-in customer
app.get('/api/measurements', protect, async (req, res) => {
  try {
    const profiles = await MeasurementProfile.find({ customer: req.user._id });
    res.json(profiles);
  } catch (error) {
    res.status(500).json({ message: 'Server error fetching profiles', error: error.message });
  }
});

// Update a measurement profile (Customer — must own the profile)
app.put('/api/measurements/:id', protect, async (req, res) => {
  try {
    const profile = await MeasurementProfile.findById(req.params.id);

    if (!profile) {
      return res.status(404).json({ message: 'Profile not found' });
    }

    // Ownership check
    if (profile.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not authorized to update this profile' });
    }

    if (req.body.profileName) profile.profileName = req.body.profileName;
    if (req.body.measurements) profile.measurements = req.body.measurements;

    const updatedProfile = await profile.save();
    res.json(updatedProfile);
  } catch (error) {
    res.status(400).json({ message: 'Failed to update measurement profile', error: error.message });
  }
});

// Delete a measurement profile (Customer — must own the profile)
app.delete('/api/measurements/:id', protect, async (req, res) => {
  try {
    const profile = await MeasurementProfile.findById(req.params.id);

    if (!profile) {
      return res.status(404).json({ message: 'Profile not found' });
    }

    if (profile.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not authorized to delete this profile' });
    }

    await profile.deleteOne();
    res.json({ message: 'Profile removed successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Server error deleting profile', error: error.message });
  }
});


// ==========================================
// 4.5 POSTEX WEBHOOKS (Logistics Automations)
// ==========================================
app.post('/api/webhooks/postex', async (req, res) => {
  try {
    const expectedKey = process.env.POSTEX_WEBHOOK_KEY;
    const expectedValue = process.env.POSTEX_WEBHOOK_VALUE;

    // Authenticate Webhook
    if (!expectedKey || req.headers[expectedKey.toLowerCase()] !== expectedValue) {
      console.warn('Unauthorized PostEx Webhook Attempt. Headers provided:', req.headers);
      return res.status(401).json({ message: 'Unauthorized webhook request' });
    }

    const payload = req.body;
    console.log('PostEx Webhook Received:', payload);

    const trackingNumber = payload.trackingNumber;
    const statusCode = payload.transactionStatusMessageCode || payload.statusCode || payload.statusId;
    const statusMessage = payload.transactionStatusMessage || payload.status || payload.remarks;

    if (!trackingNumber) {
      return res.status(400).json({ message: 'Tracking number missing in payload' });
    }

    const order = await Order.findOne({ trackingNumber });
    if (!order) {
      return res.status(404).json({ message: 'Order with this tracking number not found' });
    }

    let updatedStatus = null;

    // Map PostEx status codes to internal GT order statuses
    switch (String(statusCode)) {
      case '0004': // Package on Root (Out for delivery)
        updatedStatus = 'Ready';
        break;
      case '0005': // Delivered
        updatedStatus = 'Delivered';
        break;
      default:
        // Fallback fuzzy matching for generic string remarks
        if (typeof statusMessage === 'string') {
          const msg = statusMessage.toLowerCase();
          if (msg.includes('delivered')) updatedStatus = 'Delivered';
          else if (msg.includes('out for delivery') || msg.includes('on root')) updatedStatus = 'Ready';
        }
    }

    if (updatedStatus && order.status !== updatedStatus) {
      order.status = updatedStatus;
    }

    // Always append an internal note so admins can trace exact logistics events
    order.adminNotes.push({
      text: `PostEx Update: [Code ${statusCode || 'N/A'}] ${statusMessage || 'Status Changed'}`
    });

    await order.save();
    return res.status(200).json({ message: 'Webhook processed successfully' });

  } catch (error) {
    console.error('PostEx Webhook Error:', error);
    return res.status(500).json({ message: 'Internal Server Error processing webhook' });
  }
});

// ==========================================
// 5. ORDER ROUTES (Cash Register & Dashboard)
// ==========================================

let cachedCities = null;
let lastCacheTime = 0;

// Operational Cities caching for frontend dropdown
app.get('/api/shipping/cities', async (req, res) => {
  try {
    const now = Date.now();
    if (cachedCities && now - lastCacheTime < 12 * 60 * 60 * 1000) {
      return res.json(cachedCities);
    }
    
    const postexRes = await postexService.getOperationalCities();
    if (postexRes && postexRes.dist) {
      // Filter for cities where PostEx allows delivery
      cachedCities = postexRes.dist.filter(c => c.isDeliveryCity === 'true' || c.isDeliveryCity === true);
      lastCacheTime = now;
      res.json(cachedCities);
    } else {
      res.status(400).json({ message: 'Failed to parse cities from PostEx' });
    }
  } catch (error) {
    res.status(500).json({ message: 'Error fetching operational cities', error: error.message });
  }
});

// Place a new order (Customer)
app.post('/api/orders', protect, async (req, res) => {
  try {
    const { serviceName, styleVariations, measurementSnapshot, totalPrice, pointsUsed, promoCode, promoDiscount, isRush, referenceImageUrl, customerNote, neededByDate, deliveryCity, deliveryAddress, advancePaid, advancePaymentStatus, fabricSelection, fabricColor, fabricImageUrl, paymentReceiptUrl } = req.body;

    if (!serviceName) return res.status(400).json({ message: 'Service name is required' });
    if (!measurementSnapshot || !measurementSnapshot.measurements) return res.status(400).json({ message: 'Measurement snapshot is required' });
    if (!totalPrice || totalPrice <= 0) return res.status(400).json({ message: 'A valid total price is required' });
    if (!deliveryCity || !deliveryAddress) return res.status(400).json({ message: 'Delivery city and address are required' });

    const user = await User.findById(req.user._id);
    let actualPointsUsed = 0;
    if (pointsUsed && pointsUsed > 0) {
      if (user.loyaltyPoints >= pointsUsed) {
        user.loyaltyPoints -= pointsUsed;
        actualPointsUsed = pointsUsed;
      } else {
        return res.status(400).json({ message: 'Insufficient loyalty points' });
      }
    }

    const activeSeason = await SeasonConfig.findOne({ isActive: true });
    const isGoldMember = req.user.membershipLevel === 'Gold';
    const isPriority = activeSeason ? isGoldMember : false;
    const pointsEarned = Math.floor(totalPrice / 100);

    const order = new Order({
      customer: req.user._id,
      serviceName,
      styleVariations,
      measurementSnapshot,
      fabricSelection: fabricSelection || 'Provide my own fabric',
      fabricColor: fabricColor || '',
      fabricImageUrl: fabricImageUrl || '',
      totalPrice,
      advancePaid: advancePaid || 0,
      remainingBalance: totalPrice - (advancePaid || 0),
      advancePaymentStatus: advancePaymentStatus || 'Pending',
      pointsEarned,
      pointsUsed: actualPointsUsed,
      promoCode: promoCode || null,
      promoDiscount: promoDiscount || 0,
      deliveryCity,
      deliveryAddress,
      isPriority,
      isRush: isRush === true,
      season: activeSeason ? activeSeason.name : '',
      referenceImageUrl: referenceImageUrl || null,
      customerNote: customerNote || '',     // Feature 1
      neededByDate: neededByDate || null,   // Feature 8
      paymentReceiptUrl: paymentReceiptUrl || ''
    });

    const createdOrder = await order.save();

    // ── POSTEX INTEGRATION: PUSH ORDER TO 3PL ──────────────────────────────
    try {
      const postexPayload = {
        cityName: deliveryCity,
        customerName: user.name,
        customerPhone: user.phone || '03000000000',
        deliveryAddress: deliveryAddress,
        invoicePayment: createdOrder.remainingBalance, // CRITICAL: Only collect remaining balance via COD
        orderRefNumber: createdOrder.orderNumber,
        invoiceDivision: 1,
        items: 1,
        orderType: 'Normal',
        pickupAddressCode: process.env.POSTEX_PICKUP_ADDRESS_CODE || '001'
      };
      
      const postexRes = await postexService.createOrder(postexPayload);
      if (postexRes && postexRes.statusCode === '200' && postexRes.dist) {
        createdOrder.trackingNumber = postexRes.dist.trackingNumber;
        createdOrder.postexSyncStatus = 'Synced';
      } else {
        createdOrder.postexSyncStatus = 'Failed';
        console.error('PostEx returned an error status:', postexRes);
      }
      await createdOrder.save();
    } catch (postexErr) {
      console.error('Graceful Degradation: PostEx Order Creation Failed:', postexErr.message);
      createdOrder.postexSyncStatus = 'Failed';
      await createdOrder.save();
    }
    // ───────────────────────────────────────────────────────────────────────

    // Update user location if provided
    if (deliveryCity || deliveryAddress) {
      if (!user.location) user.location = {};
      if (deliveryCity) user.location.city = deliveryCity;
      if (deliveryAddress) user.location.street = deliveryAddress;
    }

    // Loyalty points are now awarded when the order becomes active (status update)
    await user.save();

    if (actualPointsUsed > 0) {
      await LoyaltyRecord.create({
        customer: user._id,
        order: createdOrder._id,
        type: 'redeemed',
        points: actualPointsUsed,
        description: `Redeemed ${actualPointsUsed} points for order ${serviceName}`
      });
    }

    // The 'earned' loyalty record is also created when the order becomes active

    // Feature 7: Send order confirmation email (await to prevent Passenger from killing the thread)
    await sendOrderConfirmationEmail(user.email, user.name, serviceName, totalPrice, createdOrder._id)
      .catch(err => console.error('Confirmation email failed:', err.message));

    // Send admin notification email
    await sendAdminNewOrderNotification(user.name, serviceName, totalPrice, createdOrder._id, isPriority, createdOrder.isRush, paymentReceiptUrl)
      .catch(err => console.error('Admin notification email failed:', err.message));

    // Send WhatsApp confirmation
    if (user.phone) {
      await sendWhatsappOrderConfirmation(user.phone, user.name, serviceName, totalPrice, createdOrder._id)
        .catch(err => console.error('WhatsApp confirmation failed:', err.message));
    }
    
    // Send admin WhatsApp notification
    await sendAdminNewOrderWhatsapp(user.name, serviceName, totalPrice, createdOrder._id, paymentReceiptUrl)
      .catch(err => console.error('Admin WhatsApp notification failed:', err.message));

    res.status(201).json(createdOrder);
  } catch (error) {
    res.status(400).json({ message: 'Order creation failed', error: error.message });
  }
});

// Get logged-in customer's full order history
app.get('/api/orders/myorders', protect, async (req, res) => {
  try {
    const orders = await Order.find({ customer: req.user._id })
      .select('-adminNotes -measurementSnapshot') // Exclude heavy data not needed in the list
      .sort({ createdAt: -1 })
      .lean();
    res.json(orders);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch orders', error: error.message });
  }
});

// Get a single order by ID (Customer — must own the order, or Admin)
app.get('/api/orders/:id', protect, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id).populate('customer', 'name email membershipLevel');

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    // Allow if the requester is the owner OR an admin
    const isOwner = order.customer._id.toString() === req.user._id.toString();
    const isAdmin = req.user.role === 'Admin';

    if (!isOwner && !isAdmin) {
      return res.status(403).json({ message: 'Not authorized to view this order' });
    }

    res.json(order);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch order', error: error.message });
  }
});

// Live Order Tracking Timeline (Customer / Admin)
app.get('/api/orders/:id/tracking', protect, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found' });
    
    const isOwner = order.customer.toString() === req.user._id.toString();
    const isAdmin = req.user.role === 'Admin';

    if (!isOwner && !isAdmin) {
      return res.status(403).json({ message: 'Not authorized' });
    }

    if (!order.trackingNumber) {
      return res.json({ history: [], message: 'No tracking number assigned yet' });
    }

    const trackRes = await postexService.trackBulkOrders([order.trackingNumber]);
    if (trackRes && trackRes.dist && trackRes.dist.length > 0) {
      const trackingData = trackRes.dist[0].trackingResponse || {};
      return res.json({ history: trackingData.transactionStatusHistory || [] });
    }
    return res.json({ history: [] });
  } catch (error) {
    console.error('Failed to fetch tracking details:', error);
    res.status(500).json({ message: 'Error fetching live tracking' });
  }
});

// Airway Bill PDF Generation (Admin)
app.get('/api/admin/orders/labels', protect, admin, async (req, res) => {
  try {
    const { trackingNumbers } = req.query; // Comma separated string
    if (!trackingNumbers) return res.status(400).json({ message: 'No tracking numbers provided' });

    const pdfBuffer = await postexService.getInvoice(trackingNumbers);
    
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="shipping_labels_${Date.now()}.pdf"`);
    res.send(Buffer.from(pdfBuffer, 'binary'));
  } catch (error) {
    console.error('Failed to generate shipping labels:', error);
    res.status(500).json({ message: 'Error fetching shipping labels from PostEx' });
  }
});

// Get ALL orders — Admin Dashboard
// Also supports ?membership=Gold for VIP filtering (PDF §11)
app.get('/api/orders', protect, admin, async (req, res) => {
  try {
    const orders = await Order.find({})
      .select('-measurementSnapshot')
      .populate('customer', 'name email membershipLevel loyaltyPoints tags')
      .sort({ createdAt: -1 })
      .lean();

    // Optional filter by customer membership level for VIP priority view
    const { membership } = req.query;
    if (membership) {
      const filtered = orders.filter(
        o => o.customer && o.customer.membershipLevel === membership
      );
      return res.json(filtered);
    }

    res.json(orders);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch all orders', error: error.message });
  }
});

// Update order status — Admin Dashboard (Feature 4: also sets estimatedDelivery)
// Valid statuses: Pending → Cutting → Stitching → Ready → Delivered
app.put('/api/orders/:id/status', protect, admin, async (req, res) => {
  try {
    const { status, estimatedDelivery } = req.body;

    const validStatuses = ['Pending', 'Cutting', 'Stitching', 'Ready', 'Delivered', 'Cancelled'];
    if (!status || !validStatuses.includes(status)) {
      return res.status(400).json({ message: `Status must be one of: ${validStatuses.join(', ')}` });
    }

    const order = await Order.findById(req.params.id).populate('customer', 'name email phone membershipLevel loyaltyPoints tags');
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    order.status = status;
    if (estimatedDelivery) order.estimatedDelivery = new Date(estimatedDelivery); // Feature 4

    const activeStatuses = ['Approved', 'Cutting', 'Stitching', 'Ready', 'Delivered'];
    if (activeStatuses.includes(status) && !order.pointsAwarded && order.pointsEarned > 0) {
      if (order.customer && order.customer._id) {
        order.customer.loyaltyPoints += order.pointsEarned;
        order.customer.membershipLevel = upgradeMembership(order.customer.loyaltyPoints);
        await order.customer.save();

        await LoyaltyRecord.create({
          customer: order.customer._id,
          order: order._id,
          type: 'earned',
          points: order.pointsEarned,
          description: `Earned ${order.pointsEarned} points as order ${order.orderNumber || order.serviceName || ''} became active`
        });
      }
      order.pointsAwarded = true;
    }

    const updatedOrder = await order.save();

    // Feature 7: Send email & WhatsApp to customer on meaningful status changes (await them)
    if (order.customer) {
      if (order.customer.email) {
        await sendStatusUpdateEmail(order.customer.email, order.customer.name, order.serviceName, status, order.estimatedDelivery)
          .catch(err => console.error('Status email failed:', err.message));
      }
      if (order.customer.phone) {
        await sendWhatsappStatusUpdate(order.customer.phone, order.customer.name, order.serviceName, status, order.estimatedDelivery)
          .catch(err => console.error('WhatsApp status update failed:', err.message));
      }
    }

    res.json(updatedOrder);
  } catch (error) {
    res.status(500).json({ message: 'Failed to update order status', error: error.message });
  }
});


// ==========================================
// 6. LOYALTY POINTS ROUTES (PDF §12)
// ==========================================

// Redeem loyalty points for a discount on an order
// Body: { pointsToRedeem: Number, orderId: String }
// Rule: 10 points = Rs.100 discount
app.post('/api/loyalty/redeem', protect, async (req, res) => {
  try {
    const { pointsToRedeem, orderId } = req.body;

    if (!pointsToRedeem || pointsToRedeem <= 0) {
      return res.status(400).json({ message: 'Please provide a valid number of points to redeem' });
    }

    const user = await User.findById(req.user._id);

    if (user.loyaltyPoints < pointsToRedeem) {
      return res.status(400).json({
        message: `Insufficient points. You have ${user.loyaltyPoints} points, but tried to redeem ${pointsToRedeem}`
      });
    }

    // Redemption rate: 10 points = Rs.100 discount
    const discountAmount = (pointsToRedeem / 10) * 100;

    // Deduct the redeemed points from the user's total
    user.loyaltyPoints -= pointsToRedeem;

    // Membership level can drop after redemption
    user.membershipLevel = upgradeMembership(user.loyaltyPoints);
    await user.save();

    // Create a redemption transaction record
    await LoyaltyRecord.create({
      customer: user._id,
      order: orderId || null,
      type: 'redeemed',
      points: pointsToRedeem,
      description: `Redeemed ${pointsToRedeem} points for Rs.${discountAmount} discount`
    });

    res.json({
      message: `Successfully redeemed ${pointsToRedeem} points for a Rs.${discountAmount} discount`,
      discountAmount,
      remainingPoints: user.loyaltyPoints,
      membershipLevel: user.membershipLevel
    });
  } catch (error) {
    res.status(500).json({ message: 'Redemption failed', error: error.message });
  }
});

// Get current user's full loyalty transaction history
app.get('/api/loyalty/history', protect, async (req, res) => {
  try {
    const records = await LoyaltyRecord.find({ customer: req.user._id })
      .sort({ createdAt: -1 })
      .populate('order', 'serviceName totalPrice status');

    res.json({
      totalPoints: req.user.loyaltyPoints,
      membershipLevel: req.user.membershipLevel,
      history: records
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch loyalty history', error: error.message });
  }
});


// ==========================================
// 7. ADMIN — CUSTOMER INSIGHTS (PDF §11)
// ==========================================

// Get all customers with their loyalty stats (Admin Only)
// Supports ?level=Gold to filter VIP customers
app.get('/api/admin/customers', protect, admin, async (req, res) => {
  try {
    const filter = { role: 'Customer' };

    // Filter by membership level — useful for identifying Gold/VIP customers
    if (req.query.level) {
      filter.membershipLevel = req.query.level;
    }

    const customers = await User.find(filter)
      .select('-password')
      .sort({ loyaltyPoints: -1 }); // Highest points first (most valuable customers)

    res.json(customers);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch customers', error: error.message });
  }
});

// Get all orders for a specific customer (Admin Only)
app.get('/api/admin/customers/:id/orders', protect, admin, async (req, res) => {
  try {
    const customer = await User.findById(req.params.id).select('-password');
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' });
    }

    const orders = await Order.find({ customer: req.params.id }).sort({ createdAt: -1 });

    res.json({
      customer,
      orders
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch customer orders', error: error.message });
  }
});

// Delete a customer (Admin Only)
app.delete('/api/admin/customers/:id', protect, admin, async (req, res) => {
  try {
    const customer = await User.findById(req.params.id);
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' });
    }
    
    await User.findByIdAndDelete(req.params.id);
    res.json({ message: 'Customer deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to delete customer', error: error.message });
  }
});


// ==========================================
// IMAGE UPLOAD ROUTE (Cloudinary)
// ==========================================

/**
 * POST /api/upload/reference-image
 *
 * Accepts a single image file (field name: 'image').
 * Uploads it directly to Cloudinary and returns the secure URL.
 *
 * Workflow:
 *   1. Frontend picks a file → sends it here as multipart/form-data
 *   2. multer-storage-cloudinary streams it straight to Cloudinary
 *   3. This route returns { url } to the frontend
 *   4. Frontend includes that URL in the POST /api/orders body as referenceImageUrl
 *
 * File limits: JPG / PNG / WEBP only, max 5 MB
 */
app.post('/api/upload/reference-image', protect, upload.single('image'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No image file provided' });
    }

    console.log('UPLOAD SUCCESS, REQ.FILE:', req.file);
    // Cloudinary URL is attached by multer-storage-cloudinary automatically
    res.json({
      message: 'Image uploaded successfully',
      url: req.file.secure_url || req.file.url || req.file.path,
      publicId: req.file.public_id || req.file.filename
    });
  } catch (error) {
    res.status(500).json({ message: 'Image upload failed', error: error.message });
  }
});


// ==========================================
// 8. SEASON & PRIORITY QUEUE ROUTES
// ==========================================

/**
 * PRIORITY QUEUE LOGIC:
 * During a peak season (Ramazan/Eid), orders are served in this order:
 *   1. isPriority: true  (Gold members — auto-assigned)
 *   2. isRush: true      (customer-requested rush, regardless of tier)
 *   3. Membership rank   (Gold > Silver > Bronze)
 *   4. Order date        (oldest first — FIFO within the same rank)
 *
 * This ensures VIP customers never miss their Eid suits.
 */

// Get the currently active season info (Public — shown on frontend banner)
app.get('/api/season/active', async (req, res) => {
  try {
    const season = await SeasonConfig.findOne({ isActive: true });
    if (!season) {
      return res.json({ active: false, season: null });
    }
    res.json({ active: true, season });
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch active season', error: error.message });
  }
});

// Get all seasons (Admin — for history/management)
app.get('/api/season', protect, admin, async (req, res) => {
  try {
    const seasons = await SeasonConfig.find({}).sort({ createdAt: -1 });
    res.json(seasons);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch seasons', error: error.message });
  }
});

// Create a new season (Admin)
// Body: { name, type, startDate, endDate, announcement }
app.post('/api/season', protect, admin, async (req, res) => {
  try {
    const { name, type, startDate, endDate, announcement } = req.body;

    if (!name || !type || !startDate || !endDate) {
      return res.status(400).json({ message: 'Name, type, startDate and endDate are required' });
    }

    const season = await SeasonConfig.create({
      name,
      type,
      startDate,
      endDate,
      announcement: announcement || '',
      isActive: false // Always starts inactive; use the activate route to go live
    });

    res.status(201).json(season);
  } catch (error) {
    res.status(400).json({ message: 'Failed to create season', error: error.message });
  }
});

// Activate a season (Admin) — deactivates all other seasons first (only 1 active at a time)
app.put('/api/season/:id/activate', protect, admin, async (req, res) => {
  try {
    const season = await SeasonConfig.findById(req.params.id);
    if (!season) {
      return res.status(404).json({ message: 'Season not found' });
    }

    // Deactivate any currently active season first
    await SeasonConfig.updateMany({ isActive: true }, { isActive: false });

    season.isActive = true;
    await season.save();

    res.json({
      message: `'${season.name}' is now the active peak season. Gold members will receive priority on all new orders.`,
      season
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to activate season', error: error.message });
  }
});

// Deactivate the current season (Admin) — returns to normal mode
app.put('/api/season/:id/deactivate', protect, admin, async (req, res) => {
  try {
    const season = await SeasonConfig.findById(req.params.id);
    if (!season) {
      return res.status(404).json({ message: 'Season not found' });
    }

    season.isActive = false;
    await season.save();

    res.json({ message: `'${season.name}' season has ended. Priority mode is off.`, season });
  } catch (error) {
    res.status(500).json({ message: 'Failed to deactivate season', error: error.message });
  }
});

// Delete a season (Admin)
app.delete('/api/season/:id', protect, admin, async (req, res) => {
  try {
    const season = await SeasonConfig.findByIdAndDelete(req.params.id);
    if (!season) {
      return res.status(404).json({ message: 'Season not found' });
    }
    res.json({ message: 'Season deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to delete season', error: error.message });
  }
});

/**
 * GET /api/admin/orders/priority-queue
 *
 * Returns the admin's workload sorted by the priority algorithm:
 *   1. Priority (Gold members in peak season) — served first
 *   2. Rush orders
 *   3. Within same priority, sort by membership rank (Gold > Silver > Bronze)
 *   4. Within same rank, sort by order date (oldest first — FIFO)
 *
 * Optional query param: ?status=Pending  to filter by work stage
 */
app.get('/api/admin/orders/priority-queue', protect, admin, async (req, res) => {
  try {
    const filter = {};
    if (req.query.status) filter.status = req.query.status;

    const orders = await Order.find(filter)
      .populate('customer', 'name email membershipLevel loyaltyPoints')
      .sort({ createdAt: 1 }); // Start with oldest (FIFO base)

    // Membership rank weights for in-memory sort
    const membershipWeight = { Gold: 3, Silver: 2, Bronze: 1 };

    const sorted = orders.sort((a, b) => {
      if (activeSeason) {
        // ── PEAK SEASON: Admin controls priority — Gold/Rush/Tier/FIFO ──────
        if (b.isPriority !== a.isPriority) return b.isPriority - a.isPriority;
        if (b.isRush !== a.isRush) return b.isRush - a.isRush;
        const aLevel = a.customer ? (membershipWeight[a.customer.membershipLevel] || 0) : 0;
        const bLevel = b.customer ? (membershipWeight[b.customer.membershipLevel] || 0) : 0;
        if (bLevel !== aLevel) return bLevel - aLevel;
        return 0; // FIFO
      } else {
        // ── NORMAL SEASON: Sort by customer deadline (neededByDate) ─────────
        // Feature 8: neededByDate only applies outside peak season
        const aDate = a.neededByDate ? new Date(a.neededByDate).getTime() : Infinity;
        const bDate = b.neededByDate ? new Date(b.neededByDate).getTime() : Infinity;
        if (aDate !== bDate) return aDate - bDate; // soonest deadline first
        if (b.isRush !== a.isRush) return b.isRush - a.isRush;
        const aLevel = a.customer ? (membershipWeight[a.customer.membershipLevel] || 0) : 0;
        const bLevel = b.customer ? (membershipWeight[b.customer.membershipLevel] || 0) : 0;
        if (bLevel !== aLevel) return bLevel - aLevel;
        return 0; // FIFO
      }
    });

    // Check if a season is currently active so the frontend can show a banner
    const activeSeason = await SeasonConfig.findOne({ isActive: true });

    res.json({
      activeSeason: activeSeason || null,
      totalOrders: sorted.length,
      priorityOrders: sorted.filter(o => o.isPriority).length,
      rushOrders: sorted.filter(o => o.isRush).length,
      queue: sorted
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch priority queue', error: error.message });
  }
});

// Admin can manually override the priority flag on any order
// Useful for special cases outside the normal Gold/season rules
app.put('/api/admin/orders/:id/priority', protect, admin, async (req, res) => {
  try {
    const { isPriority } = req.body;
    if (typeof isPriority !== 'boolean') {
      return res.status(400).json({ message: 'isPriority must be a boolean (true or false)' });
    }

    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    order.isPriority = isPriority;
    const updated = await order.save();
    res.json(updated);
  } catch (error) {
    res.status(500).json({ message: 'Failed to update priority', error: error.message });
  }
});


// ==========================================
// HEALTH CHECK
// ==========================================

app.get('/api', (req, res) => {
  res.json({ success: true, message: 'Genius Tailors API is live!' });
});


// ==========================================
// 9. ADDITIONAL FEATURES
// ==========================================

// ── Feature 3: Cancel an Order (Customer) ───────────────────────────────────
// Only allowed if status is still 'Pending'. Once cutting starts, no cancellation.
app.put('/api/orders/:id/cancel', protect, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found' });

    if (order.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not authorized to cancel this order' });
    }
    if (order.status !== 'Pending') {
      return res.status(400).json({ message: `Cannot cancel — order is already in '${order.status}' stage` });
    }

    order.status = 'Cancelled';
    await order.save();
    res.json({ message: 'Order cancelled successfully', order });
  } catch (error) {
    res.status(500).json({ message: 'Failed to cancel order', error: error.message });
  }
});

// ── Feature 2: Admin Notes on Orders ────────────────────────────────────────
// Add a private internal note to an order (tailor-only, not visible to customer)
app.post('/api/admin/orders/:id/notes', protect, admin, async (req, res) => {
  try {
    const { text } = req.body;
    if (!text || !text.trim()) {
      return res.status(400).json({ message: 'Note text is required' });
    }

    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found' });

    order.adminNotes.push({ text: text.trim() });
    await order.save();
    res.json({ message: 'Note added', adminNotes: order.adminNotes });
  } catch (error) {
    res.status(500).json({ message: 'Failed to add note', error: error.message });
  }
});

// Delete an admin note from an order
app.delete('/api/admin/orders/:id/notes/:noteId', protect, admin, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found' });

    order.adminNotes = order.adminNotes.filter(n => n._id.toString() !== req.params.noteId);
    await order.save();
    res.json({ message: 'Note deleted', adminNotes: order.adminNotes });
  } catch (error) {
    res.status(500).json({ message: 'Failed to delete note', error: error.message });
  }
});

// ── Feature 5: Business Analytics / Stats ───────────────────────────────────
// Legacy endpoint removed - now using the comprehensive analytics endpoint at the bottom of the file.

// ── Feature 6: Password Reset via Email ─────────────────────────────────────
const crypto = require('crypto');

// Step 1: Request a password reset link
app.post('/api/auth/forgot-password', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ message: 'Email is required' });

    const user = await User.findOne({ email });
    // Always return 200 so attackers can't probe which emails exist
    if (!user) return res.json({ message: 'If that email exists, a reset link has been sent.' });

    // Generate a secure random token and store its hash in the DB
    const rawToken = crypto.randomBytes(32).toString('hex');
    user.resetPasswordToken = crypto.createHash('sha256').update(rawToken).digest('hex');
    user.resetPasswordExpires = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes
    await user.save();

    let base = req.headers.origin || process.env.FRONTEND_URL || 'http://localhost:5173';
    if (!base.startsWith('http')) base = `https://${base}`;
    const resetUrl = `${base}/reset-password/${rawToken}`;

    try {
      if (process.env.EMAIL_USER) {
        await sendPasswordResetEmail(user.email, user.name, resetUrl);
      } else {
        console.log('\n--- 🔑 DEV MODE: Password Reset Link ---\n', resetUrl, '\n---------------------------------------\n');
      }
      
      // Send WhatsApp message
      if (user.phone) {
        await sendWhatsappPasswordReset(user.phone, user.name, resetUrl);
      }
    } catch (msgError) {
      console.error('Failed to send email or whatsapp. Reset link:', resetUrl);
    }

    res.json({ message: 'If that email exists, a reset link has been generated.' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to process forgot password request', error: error.message });
  }
});

// Step 2: Submit the new password using the token from the link
app.post('/api/auth/reset-password/:token', async (req, res) => {
  try {
    const { password } = req.body;
    if (!password) return res.status(400).json({ message: 'New password is required' });

    // Hash the incoming token to compare with what's in the DB
    const hashedToken = crypto.createHash('sha256').update(req.params.token).digest('hex');

    const user = await User.findOne({
      resetPasswordToken: hashedToken,
      resetPasswordExpires: { $gt: Date.now() } // Token must not be expired
    });

    if (!user) return res.status(400).json({ message: 'Reset link is invalid or has expired' });

    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(password, salt);
    user.resetPasswordToken = null;
    user.resetPasswordExpires = null;
    await user.save();

    res.json({ message: 'Password reset successfully. You can now log in.' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to reset password', error: error.message });
  }
});

// ── Feature 9: Reorder (Duplicate a Previous Order) ─────────────────────────
// Customer can clone a past order — same service, same snapshot, same style.
// Status resets to Pending. Season/priority recalculated fresh.
app.post('/api/orders/:id/reorder', protect, async (req, res) => {
  try {
    const originalOrder = await Order.findById(req.params.id);
    if (!originalOrder) return res.status(404).json({ message: 'Original order not found' });

    if (originalOrder.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not authorized to reorder this order' });
    }

    const activeSeason = await SeasonConfig.findOne({ isActive: true });
    const isGoldMember = req.user.membershipLevel === 'Gold';
    const isPriority = activeSeason ? isGoldMember : false;
    const pointsEarned = Math.floor(originalOrder.totalPrice / 100);

    const newOrder = new Order({
      customer: req.user._id,
      serviceName: originalOrder.serviceName,
      styleVariations: originalOrder.styleVariations,
      measurementSnapshot: originalOrder.measurementSnapshot,
      totalPrice: originalOrder.totalPrice,
      pointsEarned,
      isPriority,
      isRush: false,
      season: activeSeason ? activeSeason.name : '',
      referenceImageUrl: originalOrder.referenceImageUrl || null,
      customerNote: originalOrder.customerNote || ''
      // neededByDate is NOT copied — customer sets a fresh deadline if needed
    });

    const createdOrder = await newOrder.save();

    const user = await User.findById(req.user._id);
    user.loyaltyPoints += pointsEarned;
    user.membershipLevel = upgradeMembership(user.loyaltyPoints);
    await user.save();

    await LoyaltyRecord.create({
      customer: user._id,
      order: createdOrder._id,
      type: 'earned',
      points: pointsEarned,
      description: `Reorder: Earned ${pointsEarned} points on ${originalOrder.serviceName} (Rs.${originalOrder.totalPrice})`
    });

    sendOrderConfirmationEmail(user.email, user.name, originalOrder.serviceName, originalOrder.totalPrice, createdOrder._id)
      .catch(err => console.error('Reorder confirmation email failed:', err.message));

    // Send admin notification email for reorder
    sendAdminNewOrderNotification(user.name, originalOrder.serviceName, originalOrder.totalPrice, createdOrder._id, isPriority, createdOrder.isRush)
      .catch(err => console.error('Admin reorder notification email failed:', err.message));

    // Send WhatsApp confirmation for reorder
    if (user.phone) {
      sendWhatsappOrderConfirmation(user.phone, user.name, originalOrder.serviceName, originalOrder.totalPrice, createdOrder._id)
        .catch(err => console.error('WhatsApp confirmation failed:', err.message));
    }

    res.status(201).json(createdOrder);
  } catch (error) {
    res.status(400).json({ message: 'Reorder failed', error: error.message });
  }
});


// ── Feature: Rewards (Reviews & Social) ──────────────────────────────────────

// 1. Claim Points for Google Review (Auto-approved via button click)
app.post('/api/rewards/review', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    // Ensure they haven't claimed this recently? For now, honor system.
    user.loyaltyPoints += 5;
    user.membershipLevel = upgradeMembership(user.loyaltyPoints);
    await user.save();

    await LoyaltyRecord.create({
      customer: user._id,
      type: 'earned',
      points: 5,
      description: 'Earned 5 points for leaving a Google Business Review'
    });

    res.json({ message: '5 Loyalty Points awarded for your review!', points: user.loyaltyPoints });
  } catch (error) {
    res.status(500).json({ message: 'Failed to award points', error: error.message });
  }
});

// 2. Submit a Social Media Follow Request (Instagram / TikTok)
app.post('/api/rewards/social', protect, async (req, res) => {
  try {
    const { platform, screenshot } = req.body;
    if (!platform || !screenshot) return res.status(400).json({ message: 'Platform and screenshot are required' });

    // Check if they already have a pending or approved request for this platform
    const existing = await RewardRequest.findOne({ customer: req.user._id, platform });
    if (existing) {
      if (existing.status === 'Approved') return res.status(400).json({ message: `You have already claimed points for ${platform}.` });
      if (existing.status === 'Pending') return res.status(400).json({ message: `You already have a pending request for ${platform}. Please wait for admin approval.` });
    }

    const request = new RewardRequest({
      customer: req.user._id,
      platform,
      screenshot,
      status: 'Pending',
      pointsAwarded: 5
    });
    await request.save();

    res.json({ message: 'Screenshot submitted successfully! Admin will review and approve your points soon.' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to submit reward request', error: error.message });
  }
});

// 3. Admin: Get all Pending Reward Requests
app.get('/api/admin/rewards/requests', protect, admin, async (req, res) => {
  try {
    const requests = await RewardRequest.find({ status: 'Pending' }).populate('customer', 'name email').sort('-createdAt');
    res.json(requests);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch reward requests', error: error.message });
  }
});

// 4. Admin: Approve or Reject a Reward Request
app.put('/api/admin/rewards/requests/:id', protect, admin, async (req, res) => {
  try {
    const { status } = req.body; // 'Approved' or 'Rejected'
    const request = await RewardRequest.findById(req.params.id);
    if (!request) return res.status(404).json({ message: 'Request not found' });

    if (request.status !== 'Pending') {
      return res.status(400).json({ message: 'Request is already processed' });
    }

    request.status = status;
    await request.save();

    if (status === 'Approved') {
      const user = await User.findById(request.customer);
      if (user) {
        user.loyaltyPoints += request.pointsAwarded;
        user.membershipLevel = upgradeMembership(user.loyaltyPoints);
        await user.save();

        await LoyaltyRecord.create({
          customer: user._id,
          type: 'earned',
          points: request.pointsAwarded,
          description: `Earned ${request.pointsAwarded} points for following on ${request.platform}`
        });
      }
    }

    res.json({ message: `Request has been ${status.toLowerCase()}.` });
  } catch (error) {
    res.status(500).json({ message: 'Failed to process request', error: error.message });
  }
});

// ==========================================
// 11. ADMIN USER ROUTES
// ==========================================

app.get('/api/admin/users', protect, admin, async (req, res) => {
  try {
    const users = await User.find().select('-password').sort({ createdAt: -1 }).lean();
    res.json(users);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch users', error: error.message });
  }
});

app.post('/api/admin/users', protect, admin, async (req, res) => {
  try {
    const { name, email, password, phone, role, street, city, country, measurements, profileName } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Name, email, and password are required' });
    }

    const userExists = await User.findOne({ email });
    if (userExists) {
      return res.status(400).json({ message: 'User already exists' });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const user = await User.create({
      name,
      email,
      password: hashedPassword,
      phone: phone || '',
      role: role || 'Customer',
      location: {
        street: street || '',
        city: city || '',
        country: country || 'Pakistan'
      }
    });

    if (measurements && Object.keys(measurements).length > 0) {
      const MeasurementProfile = require('../src/models/MeasurementProfile');
      await MeasurementProfile.create({
        customer: user._id,
        profileName: profileName || 'Default Admin Profile',
        measurements: measurements
      });
    }

    try {
      await sendAccountCreationEmail(user.email, user.name, password);
      console.log('Account creation email sent to:', user.email);
    } catch (err) {
      console.error('Account creation email failed:', err.message);
    }

    if (user.phone) {
      try {
        await sendWhatsappAccountCreation(user.phone, user.name, user.email, password);
        console.log('Account creation whatsapp sent to:', user.phone);
      } catch (err) {
        console.error('Account creation whatsapp failed:', err.message);
      }
    }

    res.status(201).json(user);
  } catch (error) {
    res.status(500).json({ message: 'Failed to create user', error: error.message });
  }
});

// Admin Gets a Specific Customer's Measurement Profiles
app.get('/api/admin/users/:id/measurements', protect, admin, async (req, res) => {
  try {
    const profiles = await MeasurementProfile.find({ customer: req.params.id });
    res.json(profiles);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch profiles', error: error.message });
  }
});

// Admin Creates a Measurement Profile for a Customer
app.post('/api/admin/users/:id/measurements', protect, admin, async (req, res) => {
  try {
    const { profileName, measurements } = req.body;
    if (!profileName || !measurements) {
      return res.status(400).json({ message: 'Profile name and measurements are required' });
    }
    const MeasurementProfile = require('../src/models/MeasurementProfile');
    const profile = await MeasurementProfile.create({
      customer: req.params.id,
      profileName,
      measurements
    });
    res.status(201).json(profile);
  } catch (error) {
    res.status(500).json({ message: 'Failed to create profile', error: error.message });
  }
});

// Admin Places an Order on Behalf of a Customer
app.post('/api/admin/orders/place', protect, admin, async (req, res) => {
  try {
    const { customerId, serviceName, styleVariations, measurementSnapshot, totalPrice, isRush, customerNote, neededByDate, fabricSelection, fabricColor, fabricImageUrl, deliveryCity, deliveryAddress, adminNote } = req.body;

    if (!customerId) return res.status(400).json({ message: 'Customer ID is required' });
    if (!serviceName) return res.status(400).json({ message: 'Service name is required' });
    if (!measurementSnapshot || !measurementSnapshot.measurements) return res.status(400).json({ message: 'Measurement snapshot is required' });
    if (!totalPrice || totalPrice <= 0) return res.status(400).json({ message: 'A valid total price is required' });

    const user = await User.findById(customerId);
    if (!user) return res.status(404).json({ message: 'Customer not found' });

    const activeSeason = await SeasonConfig.findOne({ isActive: true });
    const isGoldMember = user.membershipLevel === 'Gold';
    const isPriority = activeSeason ? isGoldMember : false;
    const pointsEarned = Math.floor(totalPrice / 100);

    const initialNotes = [{ text: 'Order placed by admin on behalf of customer.' }];
    if (adminNote && adminNote.trim() !== '') {
      initialNotes.push({ text: adminNote.trim() });
    }

    const order = new Order({
      customer: customerId,
      serviceName,
      styleVariations,
      measurementSnapshot,
      fabricSelection: fabricSelection || 'Provide my own fabric',
      fabricColor: fabricColor || '',
      fabricImageUrl: fabricImageUrl || '',
      totalPrice,
      pointsEarned,
      isPriority,
      isRush: isRush === true,
      season: activeSeason ? activeSeason.name : '',
      customerNote: customerNote || '',
      neededByDate: neededByDate || null,
      deliveryCity: deliveryCity || 'Hyderabad',
      deliveryAddress: deliveryAddress || 'In-store pickup',
      adminNotes: initialNotes
    });

    const createdOrder = await order.save();

    user.loyaltyPoints += pointsEarned;
    user.membershipLevel = upgradeMembership(user.loyaltyPoints);
    await user.save();

    await LoyaltyRecord.create({
      customer: user._id,
      order: createdOrder._id,
      type: 'earned',
      points: pointsEarned,
      description: `Earned ${pointsEarned} points on order for ${serviceName} (Rs.${totalPrice}) (Admin placed)`
    });

    sendOrderConfirmationEmail(user.email, user.name, serviceName, totalPrice, createdOrder._id)
      .catch(err => console.error('Confirmation email failed:', err.message));
      
    if (user.phone) {
      const { sendWhatsappOrderConfirmation } = require('../src/config/whatsapp');
      sendWhatsappOrderConfirmation(user.phone, user.name, serviceName, totalPrice, createdOrder._id)
        .catch(err => console.error('Whatsapp confirmation failed:', err.message));
    }
    
    sendAdminNewOrderNotification(user.name, serviceName, totalPrice, createdOrder._id, isPriority, createdOrder.isRush)
      .catch(err => console.error('Admin notification email failed:', err.message));

    // ── POSTEX INTEGRATION: PUSH ORDER TO 3PL ──────────────────────────────
    try {
      const postexService = require('../src/services/postexService');
      const postexPayload = {
        cityName: deliveryCity || 'Hyderabad',
        customerName: user.name,
        customerPhone: user.phone || '03000000000',
        deliveryAddress: deliveryAddress || 'GT Shop, Hyderabad',
        invoicePayment: totalPrice, // For admin orders, we might collect full COD if not paid
        orderRefNumber: createdOrder.orderNumber,
        invoiceDivision: 1,
        items: 1,
        orderType: 'Normal',
        pickupAddressCode: process.env.POSTEX_PICKUP_ADDRESS_CODE || '001'
      };
      
      const postexRes = await postexService.createOrder(postexPayload);
      if (postexRes && postexRes.statusCode === '200' && postexRes.dist) {
        createdOrder.trackingNumber = postexRes.dist.trackingNumber;
        createdOrder.postexSyncStatus = 'Synced';
      } else {
        createdOrder.postexSyncStatus = 'Failed';
        console.error('PostEx returned an error status:', postexRes);
      }
      await createdOrder.save();
    } catch (postexErr) {
      console.error('Graceful Degradation: PostEx Order Creation Failed:', postexErr.message);
      createdOrder.postexSyncStatus = 'Failed';
      await createdOrder.save();
    }
    // ───────────────────────────────────────────────────────────────────────

    res.status(201).json(createdOrder);
  } catch (error) {
    res.status(500).json({ message: 'Failed to place order', error: error.message });
  }
});


// ==========================================
// 12. FABRIC ROUTES (Admin Managed)
// ==========================================

app.get('/api/fabrics', async (req, res) => {
  try {
    const fabrics = await Fabric.find().sort({ displayOrder: 1, price: 1, createdAt: -1 });
    res.json(fabrics);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch fabrics', error: error.message });
  }
});

// Bulk Reorder Fabrics (Admin)
app.put('/api/fabrics/reorder', protect, admin, async (req, res) => {
  try {
    const { items } = req.body; // Array of { id, displayOrder }
    if (Array.isArray(items)) {
      const updatePromises = items.map(item => 
        Fabric.findByIdAndUpdate(item.id, { displayOrder: Number(item.displayOrder) || 0 })
      );
      await Promise.all(updatePromises);
    }
    const updatedFabrics = await Fabric.find().sort({ displayOrder: 1, price: 1, createdAt: -1 });
    res.json(updatedFabrics);
  } catch (error) {
    res.status(500).json({ message: 'Failed to reorder fabrics', error: error.message });
  }
});

app.post('/api/fabrics', protect, admin, upload.any(), async (req, res) => {
  try {
    let mainImageUrl = req.body.imageUrl || '';
    const files = req.files || [];

    const mainImgFile = files.find(f => f.fieldname === 'image');
    if (mainImgFile) {
      mainImageUrl = mainImgFile.secure_url || mainImgFile.url || mainImgFile.path;
    }
    req.body.imageUrl = mainImageUrl;

    let colors = [];
    if (typeof req.body.colors === 'string') {
      colors = JSON.parse(req.body.colors);
    } else if (req.body.colors) {
      colors = req.body.colors;
    }

    colors = colors.map((c, index) => {
      const colorImgFile = files.find(f => f.fieldname === `colorImage_${index}`);
      if (colorImgFile) {
        c.imageUrl = colorImgFile.secure_url || colorImgFile.url || colorImgFile.path;
      }
      return c;
    });
    req.body.colors = colors;

    if (typeof req.body.allowedServices === 'string') {
      req.body.allowedServices = JSON.parse(req.body.allowedServices);
    }

    if (req.body.displayOrder !== undefined) {
      req.body.displayOrder = Number(req.body.displayOrder) || 0;
    }

    const fabric = new Fabric(req.body);
    await fabric.save();
    res.status(201).json(fabric);
  } catch (error) {
    res.status(400).json({ message: 'Failed to create fabric', error: error.message });
  }
});

app.put('/api/fabrics/:id', protect, admin, upload.any(), async (req, res) => {
  try {
    let mainImageUrl = req.body.imageUrl || '';
    const files = req.files || [];

    const mainImgFile = files.find(f => f.fieldname === 'image');
    if (mainImgFile) {
      mainImageUrl = mainImgFile.secure_url || mainImgFile.url || mainImgFile.path;
    }
    req.body.imageUrl = mainImageUrl;

    let colors = [];
    if (typeof req.body.colors === 'string') {
      colors = JSON.parse(req.body.colors);
    } else if (req.body.colors) {
      colors = req.body.colors;
    }

    colors = colors.map((c, index) => {
      const colorImgFile = files.find(f => f.fieldname === `colorImage_${index}`);
      if (colorImgFile) {
        c.imageUrl = colorImgFile.secure_url || colorImgFile.url || colorImgFile.path;
      }
      return c;
    });
    req.body.colors = colors;

    if (typeof req.body.allowedServices === 'string') {
      req.body.allowedServices = JSON.parse(req.body.allowedServices);
    }

    if (req.body.displayOrder !== undefined) {
      req.body.displayOrder = Number(req.body.displayOrder) || 0;
    }

    const fabric = await Fabric.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!fabric) return res.status(404).json({ message: 'Fabric not found' });
    res.json(fabric);
  } catch (error) {
    res.status(400).json({ message: 'Failed to update fabric', error: error.message });
  }
});

app.delete('/api/fabrics/:id', protect, admin, async (req, res) => {
  try {
    const fabric = await Fabric.findByIdAndDelete(req.params.id);
    if (!fabric) return res.status(404).json({ message: 'Fabric not found' });
    res.json({ message: 'Fabric deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to delete fabric', error: error.message });
  }
});

// ==========================================
// 10. PUBLIC / MISC ROUTES
// ==========================================

// Contact Form Submission
app.post('/api/contact', async (req, res) => {
  try {
    const { name, email, subject, message } = req.body;

    if (!name || !email || !message) {
      return res.status(400).json({ message: 'Name, email, and message are required' });
    }

    await sendContactEmail(name, email, subject || 'General Inquiry', message);

    res.status(200).json({ message: 'Message sent successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to send message', error: error.message });
  }
});

// ==========================================
// AI & ADDITIONAL ROUTES
// ==========================================

// AI Chatbot Route
app.post('/api/chat', async (req, res) => {
  try {
    const { message, history } = req.body;
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
       return res.status(500).json({ reply: "I'm sorry, the AI assistant is currently offline. Please configure the GEMINI_API_KEY." });
    }
    
    const prompt = `You are the official AI Assistant for "Genius Tailors", a premium tailoring service. You help customers navigate our website, understand our business model, and guide them through our services. Be polite, concise, and helpful. Format your responses using markdown for readability.

### Website & Business Model Details:
1. **Making an Account**: Users can create an account by clicking the "Login" icon at the top right of the navigation bar. Having an account allows them to track orders, save measurements, and earn loyalty points.
2. **Taking & Saving Measurements**: 
   - Customers can create Measurement Profiles from their Dashboard or directly during the checkout/booking flow.
   - Note: Measurement profiles are strictly separated by garment type! For example, a Kameez Shalwar profile cannot be used to book a Waistcoat or Zardari Suit. You must create specific profiles for specific garments.
   - Zardari Suits have a special measurement profile that requires both Kameez and Waistcoat metrics.
3. **Loyalty Points & Rewards**:
   - Customers earn loyalty points based on their order total.
   - IMPORTANT: Points are NOT awarded immediately upon checkout. They are only granted once the admin verifies the order and changes the status to an active state (like "Stitching", "Cutting", etc.).
   - Points can be redeemed for promotional discounts.
4. **Ordering a Service (Booking)**: 
   - Customers can browse our "Services" page, or click "Browse Services" directly from the Measurements section.
   - We stitch Kameez Shalwar, Kurta Shalwar, Kurta Pajama, Waistcoats, Kameez Shalwar Design, Kurta Shalwar Design, Zardari Suits, Dress Shirts, and Custom Gurkha Pants (heritage and royale variants with adjustable buckle tabs and front pleats).
   - Standard services require 4 meters of fabric, BUT a Zardari Suit automatically requires 5 meters by default, and Gurkha Pants require trousers-length fabric.
   - Checkout allows selecting fabric color, collars, cuffs, pocket styles, etc.
5. **Payment Methods**:
   - Cash on Delivery or Bank Transfer.
   - For Bank Transfer/JazzCash, an interactive popup with a QR code and payment details will appear. The text details are Bank: RAAST, Til ID: 980208401, Account Title: Genius Tailors. Customers must upload their payment receipt.
6. **Social Proof**: The website displays real-time popups on the bottom right showing recent bookings by other customers.
7. **Delivery & Support**: Standard delivery takes 5-12 working days depending on the service. Customers can contact support via phone or WhatsApp at 0333-2662110 or 0324-3041248.

Answer the customer's question using this context. If they ask something outside of this, kindly guide them back to our tailoring services.

Customer message: ${message}`;
    
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }]
      })
    });

    if (!response.ok) {
      const errData = await response.json();
      throw new Error(errData.error?.message || 'Failed to fetch from Gemini API');
    }

    const data = await response.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || "I'm not sure how to respond to that.";

    res.json({ reply: text });
  } catch (error) {
    console.error('AI Chat Error:', error.message);
    res.status(500).json({ reply: 'I encountered an error trying to process your request. Please try again later.', debugError: error.message, stack: error.stack });
  }
});

// ==========================================
// 12. CRM & MARKETING ROUTES
// ==========================================

// Get 360-Degree Customer Profile (CRM)
app.get('/api/admin/crm/users/:id', protect, admin, async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select('-password');
    if (!user) return res.status(404).json({ message: 'Customer not found' });

    // Calculate real-time AOV and fetch recent orders
    const orders = await Order.find({ customer: req.params.id }).sort({ createdAt: -1 });
    
    // Aggregation for LTV and Order Count (Ensuring accuracy)
    const completedOrders = orders.filter(o => !['Cancelled', 'Refunded'].includes(o.status));
    const totalSpent = completedOrders.reduce((sum, o) => sum + o.totalPrice, 0);
    const orderCount = completedOrders.length;
    const aov = orderCount > 0 ? (totalSpent / orderCount).toFixed(2) : 0;

    // Sync database cache if it's outdated
    if (user.ltv !== totalSpent || user.orderCount !== orderCount) {
      user.ltv = totalSpent;
      user.orderCount = orderCount;
      await user.save();
    }

    res.json({
      profile: user,
      analytics: {
        totalSpent,
        orderCount,
        averageOrderValue: Number(aov),
      },
      recentOrders: orders.slice(0, 5) // Last 5 orders
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error fetching CRM profile' });
  }
});

// Update Customer Tags
app.put('/api/admin/crm/users/:id/tags', protect, admin, async (req, res) => {
  try {
    const { tags } = req.body;
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'Customer not found' });

    user.tags = tags;
    await user.save();
    res.json({ message: 'Tags updated successfully', tags: user.tags });
  } catch (error) {
    res.status(500).json({ message: 'Server error updating tags' });
  }
});

// Update Admin Private Notes
app.put('/api/admin/crm/users/:id/notes', protect, admin, async (req, res) => {
  try {
    const { adminNotes } = req.body;
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'Customer not found' });

    user.adminNotes = adminNotes;
    await user.save();
    res.json({ message: 'Admin notes updated successfully', adminNotes: user.adminNotes });
  } catch (error) {
    res.status(500).json({ message: 'Server error updating admin notes' });
  }
});

// ==========================================
// 13. PROMO CODE ENGINE ROUTES
// ==========================================

app.get('/api/promos', protect, admin, async (req, res) => {
  try {
    const promos = await Promo.find().sort({ createdAt: -1 });
    res.json(promos);
  } catch (error) {
    res.status(500).json({ message: 'Server error fetching promos' });
  }
});

app.post('/api/promos', protect, admin, async (req, res) => {
  try {
    const promo = new Promo(req.body);
    await promo.save();

    // Broadcast Campaign to Targeted Users (Non-blocking)
    const broadcastPromo = async () => {
      try {
        let query = {};
        if (promo.requiredTags && promo.requiredTags.length > 0) {
          query = { tags: { $in: promo.requiredTags } };
        }
        
        const targetUsers = await User.find(query);
        const discountText = promo.discountType === 'Percentage' ? `${promo.discountValue}% OFF` : `Rs. ${promo.discountValue} OFF`;

        for (const user of targetUsers) {
          if (user.email) sendPromoEmail(user.email, user.name, promo.code, discountText, promo.minSpend, promo.expiryDate).catch(e => console.error('Promo email error:', e));
          if (user.phone) sendPromoWhatsapp(user.phone, user.name, promo.code, discountText, promo.minSpend, promo.expiryDate).catch(e => console.error('Promo WhatsApp error:', e));
        }
      } catch (err) {
        console.error('Failed to broadcast promo campaign:', err);
      }
    };

    // Execute broadcast in background
    broadcastPromo();

    res.status(201).json(promo);
  } catch (error) {
    if (error.code === 11000) return res.status(400).json({ message: 'Promo code already exists' });
    res.status(500).json({ message: 'Server error creating promo code' });
  }
});

app.delete('/api/promos/:id', protect, admin, async (req, res) => {
  try {
    await Promo.findByIdAndDelete(req.params.id);
    res.json({ message: 'Promo deleted' });
  } catch (error) {
    res.status(500).json({ message: 'Server error deleting promo' });
  }
});

app.post('/api/promos/validate', protect, async (req, res) => {
  try {
    const { code, cartTotal } = req.body;
    const promo = await Promo.findOne({ code: code.toUpperCase(), isActive: true });

    if (!promo) return res.status(404).json({ message: 'Invalid or expired promo code' });
    
    if (new Date() > new Date(promo.expiryDate)) {
      return res.status(400).json({ message: 'This promo code has expired' });
    }

    if (cartTotal < promo.minSpend) {
      return res.status(400).json({ message: `Minimum spend of Rs. ${promo.minSpend} required` });
    }

    // Check tags if the promo is restricted
    if (promo.requiredTags && promo.requiredTags.length > 0) {
      const user = await User.findById(req.user.id);
      const hasRequiredTag = promo.requiredTags.some(tag => user.tags.includes(tag));
      if (!hasRequiredTag) {
        return res.status(403).json({ message: 'You are not eligible for this promo code' });
      }
    }

    res.json(promo);
  } catch (error) {
    res.status(500).json({ message: 'Server error validating promo' });
  }
});

// ==========================================
// 14. ABANDONED CART ENGINE ROUTES
// ==========================================

// Create or update an abandoned cart session
app.post('/api/abandoned-carts', async (req, res) => {
  try {
    const { customerId, customerEmail, customerPhone, customerName, serviceName, totalPrice, dropoffStep, completedSteps, sessionId } = req.body;
    
    // If we have a sessionId (from frontend state), we update the existing record
    // Otherwise we create a new one
    let cart;
    if (sessionId) {
      cart = await AbandonedCart.findById(sessionId);
    }
    
    if (cart) {
      cart.dropoffStep = dropoffStep || cart.dropoffStep;
      cart.completedSteps = completedSteps || cart.completedSteps;
      if (customerEmail) cart.customerEmail = customerEmail;
      if (customerPhone) cart.customerPhone = customerPhone;
      if (customerName) cart.customerName = customerName;
      if (totalPrice) cart.totalPrice = totalPrice;
      await cart.save();
    } else {
      cart = new AbandonedCart({
        customer: customerId || null,
        customerEmail,
        customerPhone,
        customerName,
        serviceName,
        totalPrice,
        dropoffStep,
        completedSteps
      });
      await cart.save();
    }
    
    res.status(201).json(cart);
  } catch (error) {
    res.status(500).json({ message: 'Server error tracking abandoned cart' });
  }
});

// Get all abandoned carts for Admin Panel
app.get('/api/abandoned-carts', protect, admin, async (req, res) => {
  try {
    const carts = await AbandonedCart.find().sort({ createdAt: -1 }).populate('customer', 'name email phone tags');
    res.json(carts);
  } catch (error) {
    res.status(500).json({ message: 'Server error fetching abandoned carts' });
  }
});

// Bulk Delete Abandoned Carts (Admin Only)
app.post('/api/abandoned-carts/bulk-delete', protect, admin, async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: 'No IDs provided' });
    }
    await AbandonedCart.deleteMany({ _id: { $in: ids } });
    res.json({ message: 'Carts deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to delete abandoned carts', error: error.message });
  }
});

// Mark an abandoned cart as recovered or update status
app.put('/api/abandoned-carts/:id/recover', protect, admin, async (req, res) => {
  try {
    const { status, messageSent } = req.body;
    const cart = await AbandonedCart.findById(req.params.id);
    if (!cart) return res.status(404).json({ message: 'Cart not found' });
    
    if (status) cart.recoveryStatus = status;
    if (messageSent !== undefined) {
      cart.recoveryMessageSent = messageSent;
      
      // Feature: Auto-Send Recovery WhatsApp Message
      const targetPhone = req.body.phone || cart.customerPhone;
      if (messageSent && req.body.sendAutoMessage && targetPhone) {
        sendRecoveryWhatsapp(targetPhone, cart.customerName || 'Valued Customer').catch(err => console.error('Failed to send auto-recovery whatsapp:', err));
      }
    }
    
    await cart.save();
    res.json(cart);
  } catch (error) {
    res.status(500).json({ message: 'Server error updating abandoned cart' });
  }
});

// Notify Admin about Abandoned Cart
app.post('/api/abandoned-carts/:id/notify-admin', protect, async (req, res) => {
  try {
    const cart = await AbandonedCart.findById(req.params.id);
    if (!cart) return res.status(404).json({ message: 'Cart not found' });
    
    // Prevent spamming if already recovered or marked lost
    if (cart.recoveryStatus !== 'Pending') return res.json({ message: 'Cart no longer pending' });
    
    // Notify admin via Email & WhatsApp
    await sendAdminAbandonedCartEmail(cart.customerName || 'Guest', cart.serviceName, cart.totalPrice, cart.dropoffStep).catch(e => console.error(e));
    await sendAdminAbandonedCartWhatsapp(cart.customerName || 'Guest', cart.serviceName, cart.totalPrice, cart.dropoffStep).catch(e => console.error(e));
    
    res.json({ message: 'Admin notified' });
  } catch (error) {
    res.status(500).json({ message: 'Server error updating abandoned cart' });
  }
});

// Delete Abandoned Cart (Admin Only)
app.delete('/api/abandoned-carts/:id', protect, admin, async (req, res) => {
  try {
    const cart = await AbandonedCart.findById(req.params.id);
    if (!cart) {
      return res.status(404).json({ message: 'Cart not found' });
    }
    
    await AbandonedCart.findByIdAndDelete(req.params.id);
    res.json({ message: 'Cart deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to delete abandoned cart', error: error.message });
  }
});
// ==========================================
// 15. ADMIN ANALYTICS & DASHBOARD STATS
// ==========================================

app.get('/api/admin/stats', protect, admin, async (req, res) => {
  try {
    const totalOrders = await Order.countDocuments();
    const totalCustomers = await User.countDocuments({ role: 'Customer' });
    
    // Revenue and top services
    const orders = await Order.find();
    let totalRevenue = 0;
    const servicesCount = {};
    const statusCount = { Pending: 0, Cutting: 0, Stitching: 0, Ready: 0, Delivered: 0, Cancelled: 0 };
    
    // Time-series data grouping (Last 6 Months)
    const monthlyRevenue = {};
    const monthlyOrders = {};

    // Prefill last 6 months to ensure Recharts always renders (needs >= 2 data points)
    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setMonth(d.getMonth() - i);
      const monthStr = d.toLocaleString('default', { month: 'short' });
      monthlyRevenue[monthStr] = 0;
      monthlyOrders[monthStr] = 0;
    }

    orders.forEach(o => {
      if (o.status !== 'Cancelled') {
        totalRevenue += o.totalPrice || 0;
      }
      
      servicesCount[o.serviceName] = (servicesCount[o.serviceName] || 0) + 1;
      if (statusCount[o.status] !== undefined) {
        statusCount[o.status] += 1;
      }

      // Group by Month (e.g., "Jan", "Feb")
      const date = new Date(o.createdAt);
      const month = date.toLocaleString('default', { month: 'short' });
      
      // Only track if it falls in our prefilled months (last 6)
      if (monthlyOrders[month] !== undefined) {
        monthlyOrders[month] += 1;
        if (o.status !== 'Cancelled') {
          monthlyRevenue[month] += (o.totalPrice || 0);
        }
      }
    });

    const topServices = Object.keys(servicesCount)
      .map(name => ({ _id: name, count: servicesCount[name] }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const byStatus = Object.keys(statusCount).map(key => ({
      _id: key,
      count: statusCount[key]
    }));

    // Format time-series data for recharts
    const chartData = Object.keys(monthlyOrders).map(month => ({
      name: month,
      revenue: monthlyRevenue[month] || 0,
      orders: monthlyOrders[month] || 0
    }));

    res.json({
      orders: { total: totalOrders, byStatus },
      customers: { total: totalCustomers },
      revenue: { total: totalRevenue },
      services: { topServices },
      chartData // Sent to frontend for rendering AreaChart
    });

  } catch (error) {
    res.status(500).json({ message: 'Server error fetching dashboard stats' });
  }
});

// ==========================================
// 14. BLOG & MEDIA ROUTES
// ==========================================

// Upload Media for Blog (Admin)
app.post('/api/upload', protect, admin, upload.any(), (req, res) => {
  try {
    const files = req.files || (req.file ? [req.file] : []);
    if (files && files.length > 0) {
      const uploadedFiles = files.map(file => ({
        url: file.secure_url || file.url || file.path,
        name: file.originalname || 'image'
      })).filter(f => Boolean(f.url));

      if (uploadedFiles.length > 0) {
        return res.json({ 
          url: uploadedFiles[0].url, 
          files: uploadedFiles 
        });
      }
    }
    
    res.status(400).json({ message: 'Image upload failed to process the file URL' });
  } catch (err) {
    res.status(500).json({ message: 'Image upload error', error: err.message });
  }
});

// Create a new blog post (Admin)
app.post('/api/blogs', protect, admin, async (req, res) => {
  try {
    let { 
      title, slug, content, summary, excerpt, category, 
      featuredImage, altText, galleryImages, tags, keywords, 
      metaTitle, metaDescription, status 
    } = req.body;
    
    if (!slug) {
      slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
    }

    const blogExists = await Blog.findOne({ slug });
    if (blogExists) {
      return res.status(400).json({ message: 'Blog with this slug already exists' });
    }

    const blog = await Blog.create({
      title,
      slug,
      content,
      summary: summary || excerpt || '',
      excerpt: excerpt || summary || '',
      category: category || 'Bespoke Tailoring',
      featuredImage: featuredImage || '',
      altText: altText || '',
      galleryImages: Array.isArray(galleryImages) ? galleryImages : [],
      tags: tags || keywords || [],
      keywords: keywords || tags || [],
      metaTitle: metaTitle || '',
      metaDescription: metaDescription || '',
      status: status || 'draft'
    });

    // Notify all customers via WhatsApp and Email if published
    if (status === 'published') {
      User.find({ role: { $ne: 'admin' } }).then(customers => {
        customers.forEach(c => {
          if (c.phone) {
            sendNewBlogWhatsapp(c.phone, c.name, blog.title, blog.summary || blog.excerpt, blog.slug).catch(e => console.error('Blog WA broadcast error:', e));
          }
          if (c.email) {
            sendNewBlogEmail(c.email, c.name, blog.title, blog.summary || blog.excerpt, blog.slug).catch(e => console.error('Blog Email broadcast error:', e));
          }
        });
      }).catch(err => console.error('Fetch customers for blog broadcast error:', err));
    }

    res.status(201).json(blog);
  } catch (error) {
    res.status(500).json({ message: 'Failed to create blog post', error: error.message });
  }
});

// Get all blog posts (Public for published, Admin for all)
app.get('/api/blogs', async (req, res) => {
  try {
    const { status, search, category, limit = 50, page = 1 } = req.query;
    const filter = {};
    if (status && status !== 'all') filter.status = status;
    if (category && category !== 'all') filter.category = category;
    if (search) {
      filter.$or = [
        { title: { $regex: search, $options: 'i' } },
        { tags: { $in: [new RegExp(search, 'i')] } },
        { keywords: { $in: [new RegExp(search, 'i')] } }
      ];
    }
    
    // Simple pagination
    const skip = (page - 1) * limit;

    const blogs = await Blog.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(Number(limit));
      
    const total = await Blog.countDocuments(filter);
    
    res.json({ blogs, total, page: Number(page), pages: Math.ceil(total / limit) });
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch blogs', error: error.message });
  }
    
    // Simple pagination
    const skip = (page - 1) * limit;

    const blogs = await Blog.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(Number(limit));
      
    const total = await Blog.countDocuments(filter);
    
    res.json({ blogs, total, page: Number(page), pages: Math.ceil(total / limit) });
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch blogs', error: error.message });
  }
});

// Get a single blog by slug (Public)
app.get('/api/blogs/:slug', async (req, res) => {
  try {
    const blog = await Blog.findOne({ slug: req.params.slug });
    if (!blog) {
      return res.status(404).json({ message: 'Blog not found' });
    }
    res.json(blog);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch blog', error: error.message });
  }
});

// Record blog view (Public)
app.post('/api/blogs/:slug/view', async (req, res) => {
  try {
    const blog = await Blog.findOne({ slug: req.params.slug });
    if (!blog) {
      return res.status(404).json({ message: 'Blog post not found' });
    }

    const todayStr = new Date().toISOString().split('T')[0];
    
    // Update daily views
    const dayEntryIndex = blog.dailyViews.findIndex(d => d.date === todayStr);
    if (dayEntryIndex > -1) {
      blog.dailyViews[dayEntryIndex].count += 1;
    } else {
      blog.dailyViews.push({ date: todayStr, count: 1 });
    }

    // Auto-calculate reading time (~200 words/min)
    const wordCount = (blog.content || '').split(/\s+/).filter(Boolean).length;
    blog.readTimeMinutes = Math.max(1, Math.ceil(wordCount / 200));
    blog.viewsCount += 1;

    await blog.save();
    res.json({ viewsCount: blog.viewsCount, readTimeMinutes: blog.readTimeMinutes });
  } catch (error) {
    console.error('Blog view tracking error:', error);
    res.status(500).json({ message: 'Failed to record view' });
  }
});

// Like a blog post (Public)
app.post('/api/blogs/:id/like', async (req, res) => {
  try {
    const blog = await Blog.findByIdAndUpdate(
      req.params.id,
      { $inc: { likesCount: 1 } },
      { new: true }
    );
    if (!blog) return res.status(404).json({ message: 'Blog post not found' });
    res.json({ likesCount: blog.likesCount });
  } catch (error) {
    res.status(500).json({ message: 'Failed to like blog post' });
  }
});

// Share a blog post (Public)
app.post('/api/blogs/:id/share', async (req, res) => {
  try {
    const blog = await Blog.findByIdAndUpdate(
      req.params.id,
      { $inc: { sharesCount: 1 } },
      { new: true }
    );
    if (!blog) return res.status(404).json({ message: 'Blog post not found' });
    res.json({ sharesCount: blog.sharesCount });
  } catch (error) {
    res.status(500).json({ message: 'Failed to record share' });
  }
});

// Get Blog Analytics (Admin)
app.get('/api/admin/blogs/analytics', protect, admin, async (req, res) => {
  try {
    const blogs = await Blog.find();

    let totalViews = 0;
    let totalLikes = 0;
    let totalShares = 0;
    let totalPublished = 0;
    let totalDrafts = 0;

    const dailyMap = {};

    blogs.forEach(b => {
      totalViews += (b.viewsCount || 0);
      totalLikes += (b.likesCount || 0);
      totalShares += (b.sharesCount || 0);
      if (b.status === 'published') totalPublished++;
      else totalDrafts++;

      if (b.dailyViews && Array.isArray(b.dailyViews)) {
        b.dailyViews.forEach(d => {
          dailyMap[d.date] = (dailyMap[d.date] || 0) + (d.count || 0);
        });
      }
    });

    const topPosts = await Blog.find({ status: 'published' })
      .sort({ viewsCount: -1 })
      .limit(5)
      .select('title slug viewsCount likesCount sharesCount readTimeMinutes createdAt');

    // Generate last 14 days chart data
    const dailyTrends = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      dailyTrends.push({
        date: dateStr,
        label,
        views: dailyMap[dateStr] || 0
      });
    }

    res.json({
      totalPosts: blogs.length,
      totalPublished,
      totalDrafts,
      totalViews,
      totalLikes,
      totalShares,
      topPosts,
      dailyTrends
    });
  } catch (error) {
    console.error('Fetch blog analytics error:', error);
    res.status(500).json({ message: 'Failed to fetch blog analytics' });
  }
});

// Update a blog post (Admin)
app.put('/api/blogs/:id', protect, admin, async (req, res) => {
  try {
    const previousBlog = await Blog.findById(req.params.id);
    const updateData = { ...req.body };
    if (updateData.excerpt && !updateData.summary) updateData.summary = updateData.excerpt;
    if (updateData.summary && !updateData.excerpt) updateData.excerpt = updateData.summary;
    if (updateData.keywords && !updateData.tags) updateData.tags = updateData.keywords;
    if (updateData.tags && !updateData.keywords) updateData.keywords = updateData.tags;

    const blog = await Blog.findByIdAndUpdate(req.params.id, updateData, { new: true, runValidators: true });
    if (!blog) {
      return res.status(404).json({ message: 'Blog not found' });
    }

    // If blog was just changed from draft to published, notify customers
    if (blog.status === 'published' && (!previousBlog || previousBlog.status !== 'published')) {
      User.find({ role: { $ne: 'admin' } }).then(customers => {
        customers.forEach(c => {
          if (c.phone) {
            sendNewBlogWhatsapp(c.phone, c.name, blog.title, blog.summary || blog.excerpt, blog.slug).catch(e => console.error('Blog WA broadcast error:', e));
          }
          if (c.email) {
            sendNewBlogEmail(c.email, c.name, blog.title, blog.summary || blog.excerpt, blog.slug).catch(e => console.error('Blog Email broadcast error:', e));
          }
        });
      }).catch(err => console.error('Fetch customers for blog broadcast error:', err));
    }

    res.json(blog);
  } catch (error) {
    res.status(500).json({ message: 'Failed to update blog', error: error.message });
  }
});

// Delete a blog post (Admin)
app.delete('/api/blogs/:id', protect, admin, async (req, res) => {
  try {
    const blog = await Blog.findByIdAndDelete(req.params.id);
    if (!blog) {
      return res.status(404).json({ message: 'Blog not found' });
    }
    res.json({ message: 'Blog deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to delete blog', error: error.message });
  }
});

// ==========================================
// POPUPS & PROMOTIONS ENDPOINTS
// ==========================================
app.get('/api/popups', async (req, res) => {
  try {
    const popups = await Popup.find().sort({ createdAt: -1 });
    res.json(popups);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch popups', error: error.message });
  }
});

// Get Active Popup for Website Display
app.get('/api/popups/active', async (req, res) => {
  try {
    const activePopup = await Popup.findOne({ isActive: true }).sort({ createdAt: -1 });
    if (!activePopup) {
      const latestPopup = await Popup.findOne().sort({ createdAt: -1 });
      return res.json(latestPopup || null);
    }
    res.json(activePopup);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch active popup', error: error.message });
  }
});

app.post('/api/popups', protect, admin, upload.any(), async (req, res) => {
  try {
    const popupData = { ...req.body };
    const files = req.files || [];
    const imageFile = files.find(f => f.fieldname === 'image') || files[0];
    if (imageFile) {
      popupData.imageUrl = imageFile.path || imageFile.secure_url || imageFile.url;
    }
    const popup = new Popup(popupData);
    await popup.save();
    res.status(201).json(popup);
  } catch (error) {
    res.status(500).json({ message: 'Failed to create popup', error: error.message });
  }
});

app.put('/api/popups/:id', protect, admin, upload.any(), async (req, res) => {
  try {
    const updateData = { ...req.body };
    const files = req.files || [];
    const imageFile = files.find(f => f.fieldname === 'image') || files[0];
    if (imageFile) {
      updateData.imageUrl = imageFile.path || imageFile.secure_url || imageFile.url;
    }
    const popup = await Popup.findByIdAndUpdate(req.params.id, updateData, { new: true, runValidators: true });
    if (!popup) return res.status(404).json({ message: 'Popup not found' });
    res.json(popup);
  } catch (error) {
    res.status(500).json({ message: 'Failed to update popup', error: error.message });
  }
});

app.delete('/api/popups/:id', protect, admin, async (req, res) => {
  try {
    const popup = await Popup.findByIdAndDelete(req.params.id);
    if (!popup) return res.status(404).json({ message: 'Popup not found' });
    res.json({ message: 'Popup deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to delete popup', error: error.message });
  }
});

app.post(['/api/popups/:id/impression', '/api/popups/:id/track-view'], async (req, res) => {
  try {
    const popup = await Popup.findByIdAndUpdate(req.params.id, { $inc: { impressionsCount: 1, viewsCount: 1 } }, { new: true });
    res.json(popup);
  } catch (error) {
    res.status(500).json({ message: 'Failed to record impression', error: error.message });
  }
});

app.post(['/api/popups/:id/click', '/api/popups/:id/track-click'], async (req, res) => {
  try {
    const popup = await Popup.findByIdAndUpdate(req.params.id, { $inc: { clicksCount: 1 } }, { new: true });
    res.json(popup);
  } catch (error) {
    res.status(500).json({ message: 'Failed to record click', error: error.message });
  }
});

// ==========================================
// PORTFOLIO ENDPOINTS
// ==========================================
app.get('/api/portfolio', async (req, res) => {
  try {
    const items = await Portfolio.find().sort({ createdAt: -1 });
    res.json(items);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch portfolio', error: error.message });
  }
});

app.post('/api/portfolio', protect, admin, upload.single('image'), async (req, res) => {
  try {
    const data = { ...req.body };
    if (req.file) {
      data.imageUrl = req.file.path || req.file.secure_url || req.file.url;
    }
    const item = new Portfolio(data);
    await item.save();
    res.status(201).json(item);
  } catch (error) {
    res.status(500).json({ message: 'Failed to create portfolio item', error: error.message });
  }
});

app.put('/api/portfolio/:id', protect, admin, upload.single('image'), async (req, res) => {
  try {
    const data = { ...req.body };
    if (req.file) {
      data.imageUrl = req.file.path || req.file.secure_url || req.file.url;
    }
    const item = await Portfolio.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true });
    if (!item) return res.status(404).json({ message: 'Portfolio item not found' });
    res.json(item);
  } catch (error) {
    res.status(500).json({ message: 'Failed to update portfolio item', error: error.message });
  }
});

app.delete('/api/portfolio/:id', protect, admin, async (req, res) => {
  try {
    const item = await Portfolio.findByIdAndDelete(req.params.id);
    if (!item) return res.status(404).json({ message: 'Portfolio item not found' });
    res.json({ message: 'Portfolio item deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to delete portfolio item', error: error.message });
  }
});

// ==========================================
// CRM & RETARGETING CAMPAIGNS ENDPOINTS
// ==========================================

// Single customer retargeting
app.post('/api/admin/crm/users/:id/retarget', protect, admin, async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ message: 'Customer not found' });
    }

    const { promoCode = 'VIP10', discountText = '10% OFF Special VIP Offer', customMessage = '' } = req.body;

    const formattedMsg = customMessage ? customMessage
      .replace(/\{name\}/gi, user.name || 'Valued Customer')
      .replace(/\{code\}/gi, promoCode)
      .replace(/\{discount\}/gi, discountText)
      .replace(/\{link\}/gi, 'https://geniustailors.com/services') : '';

    let waSent = false;
    let emSent = false;

    if (user.phone) {
      try {
        await sendPromoWhatsapp(user.phone, user.name, promoCode, discountText, 0, null, formattedMsg);
        waSent = true;
      } catch (e) {
        console.error('WhatsApp single retarget error:', e);
      }
    }

    if (user.email) {
      try {
        await sendPromoEmail(user.email, user.name, promoCode, discountText, 0, null, formattedMsg);
        emSent = true;
      } catch (e) {
        console.error('Email single retarget error:', e);
      }
    }

    res.json({
      success: true,
      message: `Retargeting dispatched to ${user.name}! (WhatsApp: ${waSent ? '✅ Sent' : '⚠️ Offline/No Phone'}, Email: ${emSent ? '✅ Sent' : '⚠️ No Email'})`
    });
  } catch (error) {
    console.error('CRM single retarget error:', error);
    res.status(500).json({ message: error.message || 'Failed to send retargeting campaign' });
  }
});

// Segment retargeting
app.post('/api/admin/crm/retarget-segment', protect, admin, async (req, res) => {
  try {
    const { promoCode = 'VIP10', discountText = '10% OFF Special Offer', segment = 'all', customMessage = '' } = req.body;

    let query = { role: { $ne: 'admin' } };
    if (segment === 'vip') query.isVip = true;

    const users = await User.find(query);
    let count = 0;

    for (const user of users) {
      const formattedMsg = customMessage ? customMessage
        .replace(/\{name\}/gi, user.name || 'Valued Customer')
        .replace(/\{code\}/gi, promoCode)
        .replace(/\{discount\}/gi, discountText)
        .replace(/\{link\}/gi, 'https://geniustailors.com/services') : '';

      if (user.phone) {
        await sendPromoWhatsapp(user.phone, user.name, promoCode, discountText, 0, null, formattedMsg);
        count++;
      }
      if (user.email) {
        await sendPromoEmail(user.email, user.name, promoCode, discountText, 0, null, formattedMsg);
      }
    }

    res.json({ success: true, message: `Retargeting campaign dispatched to ${count} customer(s)!` });
  } catch (error) {
    console.error('CRM retarget segment error:', error);
    res.status(500).json({ message: error.message || 'Failed to send segment retargeting campaign' });
  }
});

// Retargeting Audience lookup
app.get('/api/admin/crm/retargeting/audience', protect, admin, async (req, res) => {
  try {
    const { audienceType = 'all', tier, tag } = req.query;
    let query = { role: { $ne: 'admin' } };

    if (audienceType === 'vip') query.isVip = true;
    else if (audienceType === 'tier' && tier) query.loyaltyTier = tier;
    else if (audienceType === 'tag' && tag) query.tags = tag;
    else if (audienceType === 'inactive_30') {
      const d30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      query.updatedAt = { $lte: d30 };
    } else if (audienceType === 'inactive_60') {
      const d60 = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000);
      query.updatedAt = { $lte: d60 };
    }

    const users = await User.find(query).select('-password').sort({ createdAt: -1 });
    res.json({ total: users.length, users });
  } catch (error) {
    console.error('Fetch CRM audience error:', error);
    res.status(500).json({ message: 'Failed to fetch audience' });
  }
});

// Retargeting History lookup
app.get('/api/admin/crm/retargeting/history', protect, admin, async (req, res) => {
  try {
    const history = await RetargetingCampaign.find().sort({ createdAt: -1 });
    res.json(history);
  } catch (error) {
    console.error('Fetch retargeting history error:', error);
    res.status(500).json({ message: 'Failed to fetch campaign history' });
  }
});

// Retargeting Campaign Launch
app.post('/api/admin/crm/retargeting/launch', protect, admin, async (req, res) => {
  try {
    const {
      name,
      audienceType = 'all',
      tier,
      tag,
      userId,
      promoCode = 'VIP10',
      discountType = 'Percentage',
      discountValue = 10,
      expiryDays = 7,
      ctaLink,
      customMessage = '',
      channels = ['whatsapp', 'email']
    } = req.body;

    if (!name) {
      return res.status(400).json({ message: 'Campaign name is required' });
    }

    let targetUsers = [];
    if (audienceType === 'specific') {
      if (userId) {
        const u = await User.findById(userId);
        if (u) targetUsers = [u];
      }
      if (targetUsers.length === 0) {
        targetUsers = await User.find({ role: { $ne: 'admin' } });
      }
    } else {
      let query = { role: { $ne: 'admin' } };
      if (audienceType === 'vip') query.isVip = true;
      else if (audienceType === 'tier' && tier) query.loyaltyTier = tier;
      else if (audienceType === 'tag' && tag) query.tags = tag;
      else if (audienceType === 'inactive_30') {
        const d30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
        query.updatedAt = { $lte: d30 };
      } else if (audienceType === 'inactive_60') {
        const d60 = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000);
        query.updatedAt = { $lte: d60 };
      }
      targetUsers = await User.find(query);
    }

    if (targetUsers.length === 0) {
      return res.status(400).json({ message: 'No target customers found matching your selected audience criteria.' });
    }

    let whatsappSent = 0;
    let emailsSent = 0;
    let popupCreated = false;

    const discountText = discountType === 'Percentage' ? `${discountValue}% OFF` : `Rs. ${discountValue} OFF`;
    const expDate = expiryDays ? new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000) : null;

    // Send WhatsApp messages
    if (channels.includes('whatsapp')) {
      for (const u of targetUsers) {
        if (u.phone) {
          try {
            const formattedMsg = customMessage ? customMessage
              .replace(/\{name\}/gi, u.name || 'Valued Customer')
              .replace(/\{code\}/gi, promoCode)
              .replace(/\{discount\}/gi, discountText)
              .replace(/\{link\}/gi, 'https://geniustailors.com/services') : '';

            await sendPromoWhatsapp(u.phone, u.name, promoCode, discountText, 0, expDate, formattedMsg);
            whatsappSent++;
          } catch (e) {
            console.error(`Failed to send WhatsApp to ${u.phone}:`, e);
          }
        }
      }
    }

    // Send Emails
    if (channels.includes('email')) {
      for (const u of targetUsers) {
        if (u.email) {
          try {
            const formattedMsg = customMessage ? customMessage
              .replace(/\{name\}/gi, u.name || 'Valued Customer')
              .replace(/\{code\}/gi, promoCode)
              .replace(/\{discount\}/gi, discountText)
              .replace(/\{link\}/gi, 'https://geniustailors.com/services') : '';

            await sendPromoEmail(u.email, u.name, promoCode, discountText, 0, expDate, formattedMsg);
            emailsSent++;
          } catch (e) {
            console.error(`Failed to send email to ${u.email}:`, e);
          }
        }
      }
    }

    // Create Popup if requested
    if (channels.includes('popup')) {
      try {
        await Popup.create({
          title: name,
          subtitle: `${discountText} Special Offer! Use code ${promoCode}`,
          discountText: discountText,
          promoCode: promoCode,
          buttonText: 'Claim Offer',
          buttonLink: ctaLink || '/services',
          isActive: true
        });
        popupCreated = true;
      } catch (e) {
        console.error('Failed to create campaign popup:', e);
      }
    }

    const campaignRecord = await RetargetingCampaign.create({
      name,
      targetAudience: audienceType,
      promoCode,
      discountType,
      discountValue,
      channels,
      customMessage,
      totalTargeted: targetUsers.length,
      whatsappSent,
      emailsSent,
      popupCreated,
      status: 'Completed'
    });

    res.json({
      success: true,
      message: `🎉 Campaign "${name}" dispatched successfully to ${targetUsers.length} customer(s)! (${whatsappSent} WhatsApp sent, ${emailsSent} Email sent)`,
      campaign: campaignRecord
    });
  } catch (error) {
    console.error('Launch campaign error:', error);
    res.status(500).json({ message: error.message || 'Failed to launch retargeting campaign' });
  }
});

// Delete Retargeting History Log
app.delete('/api/admin/crm/retargeting/history/:id', protect, admin, async (req, res) => {
  try {
    await RetargetingCampaign.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: 'Retargeting log deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to delete retargeting history' });
  }
});

// Customer Details for CRM
app.get('/api/admin/crm/users/:id', protect, admin, async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select('-password');
    if (!user) return res.status(404).json({ message: 'User not found' });
    const orders = await Order.find({ user: user._id }).sort({ createdAt: -1 });
    const measurements = await MeasurementProfile.find({ user: user._id });
    res.json({ user, orders, measurements });
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch user details' });
  }
});

// Customer Tagging & Notes Updates
app.put('/api/admin/crm/users/:id/tags', protect, admin, async (req, res) => {
  try {
    const user = await User.findByIdAndUpdate(req.params.id, { tags: req.body.tags }, { new: true }).select('-password');
    res.json(user);
  } catch (error) {
    res.status(500).json({ message: 'Failed to update tags' });
  }
});

app.put('/api/admin/crm/users/:id/notes', protect, admin, async (req, res) => {
  try {
    const user = await User.findByIdAndUpdate(req.params.id, { adminNotes: req.body.adminNotes }, { new: true }).select('-password');
    res.json(user);
  } catch (error) {
    res.status(500).json({ message: 'Failed to update notes' });
  }
});

connectDB().catch(err => console.error('MongoDB initial connection error:', err.message));

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));

module.exports = app;
