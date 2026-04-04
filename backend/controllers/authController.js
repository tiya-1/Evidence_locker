const User = require("../models/User");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ message: "Email and password required" });
    }
    const raw = String(email).trim();
    // Case-insensitive email (older DB rows may not be lowercased)
    let user = await User.findOne({
      email: new RegExp(`^${escapeRegex(raw)}$`, "i")
    });
    if (!user) {
      user = await User.findOne({
        username: new RegExp(`^${escapeRegex(raw)}$`, "i")
      });
    }
    if (!user) {
      console.warn("login: no user for", raw);
      return res.status(401).json({ message: "Invalid email or password" });
    }
    if (!(await bcrypt.compare(password, user.password))) {
      console.warn("login: wrong password for", user.email);
      return res.status(401).json({ message: "Invalid email or password" });
    }
    if (!process.env.JWT_SECRET) {
      console.error('login: JWT_SECRET is missing in backend/.env');
      return res.status(500).json({ message: 'JWT_SECRET missing in backend/.env' });
    }
    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, {
      expiresIn: "7d"
    });
    res.json({
      success: true,
      token,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role,
        phone: user.phone,
        city: user.city,
        barRegistration: user.barRegistration,
        specializations: user.specializations
      }
    });
  } catch (err) {
    console.error("login:", err);
    res.status(500).json({ message: "Server error" });
  }
};

exports.signup = async (req, res) => {
  try {
    const { username, email, password, phone, barRegistration, city, specializations, role } = req.body;

    console.log("📥 Incoming Registration Data:", req.body);

    const emailNorm = email.trim().toLowerCase();
    const existingUser = await User.findOne({ email: emailNorm });

    if (existingUser) {
      console.log("⚠️ User already exists");
      return res.status(400).json({ message: "User already exists" });
    }

    if (!username || !email || !password) {
      return res.status(400).json({ message: "Username, email, and password required" });
    }

    const hashedPass = await bcrypt.hash(password, 10);

    const newUser = new User({
      username,
      email: emailNorm,
      password: hashedPass,
      role: role || "lawyer",  // Default to lawyer
      phone: phone || "",
      barRegistration: barRegistration || "",
      city: city || "",
      specializations: specializations || [],
      licenseVerified: false
    });

    console.log("💾 Saving user...");

    const savedUser = await newUser.save();

    console.log("✅ Saved User in DB:", savedUser);

    // Generate token
    const token = jwt.sign({ id: savedUser._id }, process.env.JWT_SECRET, {
      expiresIn: "7d"
    });

    res.status(201).json({
      success: true,
      message: "Registration successful",
      token,
      user: {
        id: savedUser._id,
        username: savedUser.username,
        email: savedUser.email,
        role: savedUser.role
      }
    });

  } catch (err) {
    console.error("❌ Signup ERROR:", err);
    res.status(500).json({ success: false, message: "Server error: " + err.message });
  }
};