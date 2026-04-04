const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
  username: {
    type: String,
    required: true
  },
  email: {
    type: String,
    required: true,
    unique: true
  },
  password: {
    type: String,
    required: true
  },
  role: {
    type: String,
    enum: ["lawyer", "admin"],
    default: "lawyer"
  },
  // Lawyer-specific fields
  barRegistration: {
    type: String,
    sparse: true
  },
  specializations: [{
    type: String,
    enum: [
      'criminal',
      'family',
      'property',
      'consumer',
      'labour',
      'cyber',
      'immigration',
      'civil',
      'constitutional',
      'tax'
    ]
  }],
  phone: String,
  city: String,
  licenseVerified: {
    type: Boolean,
    default: false
  }
}, { timestamps: true });

module.exports = mongoose.model("User", userSchema);