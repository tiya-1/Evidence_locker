const mongoose = require('mongoose');
require('dotenv').config({ path: './backend/.env' });

const MONGO_URI = process.env.MONGO_URI;

console.log('🔍 Checking MongoDB connection...\n');

mongoose.connect(MONGO_URI)
  .then(async () => {
    console.log('✅ Connected to MongoDB Atlas\n');

    // Check collections
    const collections = await mongoose.connection.db.listCollections().toArray();
    console.log('📋 Collections in database:');
    collections.forEach(c => console.log(`   - ${c.name}`));
    
    // Check cases
    const db = mongoose.connection.db;
    const casesCollection = db.collection('cases');
    const count = await casesCollection.countDocuments();
    console.log(`\n📊 Total cases in database: ${count}`);
    
    if (count > 0) {
      const cases = await casesCollection.find({}).limit(3).toArray();
      console.log('\n📝 Sample cases:');
      cases.forEach((c, i) => {
        console.log(`\n  Case ${i + 1}:`);
        console.log(`    Title: ${c.caseTitle || c.name}`);
        console.log(`    Client: ${c.name}`);
        console.log(`    Type: ${c.caseType}`);
        console.log(`    Created: ${c.createdAt}`);
      });
    } else {
      console.log('\n⚠️  No cases found in database');
    }

    // Check users
    const usersCollection = db.collection('users');
    const userCount = await usersCollection.countDocuments();
    console.log(`\n👥 Total users in database: ${userCount}`);

    // Check evidence
    const evidenceCollection = db.collection('evidences');
    const evidenceCount = await evidenceCollection.countDocuments();
    console.log(`🔐 Total evidence records: ${evidenceCount}`);

    process.exit(0);
  })
  .catch(err => {
    console.error('❌ MongoDB Connection Error:', err.message);
    console.error('\nFull error:', err);
    process.exit(1);
  });
