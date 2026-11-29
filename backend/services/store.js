
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { isUsingFallback } = require('../config/db');

const UserModel = require('../models/User');
const ProjectModel = require('../models/Project');
const JobModel = require('../models/Job');

const DATA_DIR = path.resolve(__dirname, '../../data');
const DB_FILE = path.join(DATA_DIR, 'db_store.json');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

let localData = {
  users: [],
  projects: [],
  jobs: []
};

const loadLocalData = () => {
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw);

      localData = {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        projects: Array.isArray(parsed.projects) ? parsed.projects : [],
        jobs: Array.isArray(parsed.jobs) ? parsed.jobs : []
      };
    }
  } catch (err) {
    console.error('[Store] Error reading local data:', err.message);
  }
};

const saveLocalData = () => {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(localData, null, 2), 'utf8');
  } catch (err) {
    console.error('[Store] Error saving local data:', err.message);
  }
};

loadLocalData();

const generateId = () => new mongoose.Types.ObjectId().toString();

const normalizeId = (id) => {
  if (!id) return null;
  return id.toString();
};

// ================= USER REPOSITORY =================

const UserRepo = {
  async findById(id) {
    if (!id) return null;

    if (!isUsingFallback()) {
      return UserModel.findById(id).select('-password');
    }

    const user = localData.users.find(
      u => u._id === normalizeId(id)
    );

    if (!user) return null;

    const { password, ...safeUser } = user;
    return safeUser;
  },

  async findByEmail(email) {
    const cleanEmail = email.toLowerCase().trim();

    if (!isUsingFallback()) {
      return UserModel.findOne({ email: cleanEmail });
    }

    const user = localData.users.find(
      u => u.email === cleanEmail
    );

    if (!user) return null;

    return {
      ...user,
      comparePassword: async function (candidatePassword) {
        return bcrypt.compare(candidatePassword, user.password);
      }
    };
  },

  async create({ username, email, password }) {
    const cleanEmail = email.toLowerCase().trim();

    if (!isUsingFallback()) {
      const user = new UserModel({
        username: username.trim(),
        email: cleanEmail,
        password
      });

      await user.save();

      const userObj = user.toObject();
      delete userObj.password;

      return userObj;
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const newUser = {
      _id: generateId(),
      username: username.trim(),
      email: cleanEmail,
      password: hashedPassword,
      createdAt: new Date().toISOString()
    };

    localData.users.push(newUser);
    saveLocalData();

    const { password: _, ...safeUser } = newUser;
    return safeUser;
  }
};

// ================= PROJECT REPOSITORY =================

const ProjectRepo = {
  async countByUser(userId) {
    if (!userId) throw new Error('User ID is required');

    if (!isUsingFallback()) {
      return ProjectModel.countDocuments({ userId });
    }

    return localData.projects.filter(
      p => p.userId === normalizeId(userId)
    ).length;
  },

  async findByUser(userId) {
    if (!userId) throw new Error('User ID is required');

    if (!isUsingFallback()) {
      return ProjectModel.find({ userId })
        .sort({ createdAt: -1 });
    }

    return localData.projects
      .filter(p => p.userId === normalizeId(userId))
      .sort(
        (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
      );
  },

  async findById(projectId, userId) {
    if (!projectId || !userId) {
      throw new Error('Project ID and User ID are required');
    }

    if (!isUsingFallback()) {
      return ProjectModel.findOne({
        _id: projectId,
        userId
      });
    }

    return localData.projects.find(
      p =>
        p._id === normalizeId(projectId) &&
        p.userId === normalizeId(userId)
    ) || null;
  },

  async create(projectData) {
    if (!projectData.userId) {
      throw new Error('User ID is required to create a project');
    }

    if (!isUsingFallback()) {
      const project = new ProjectModel(projectData);
      return project.save();
    }

    const now = new Date().toISOString();

    const newProject = {
      _id: generateId(),
      status: 'READY',
      latestJobId: null,
      latestOutput: null,
      ...projectData,
      userId: normalizeId(projectData.userId),
      createdAt: now,
      updatedAt: now
    };

    localData.projects.push(newProject);
    saveLocalData();

    return newProject;
  },

  async update(projectId, updateData, userId) {
    if (!projectId || !userId) {
      throw new Error('Project ID and User ID are required');
    }

    if (!isUsingFallback()) {
      return ProjectModel.findOneAndUpdate(
        {
          _id: projectId,
          userId
        },
        {
          $set: {
            ...updateData,
            updatedAt: new Date()
          }
        },
        {
          new: true,
          runValidators: true
        }
      );
    }

    const index = localData.projects.findIndex(
      p =>
        p._id === normalizeId(projectId) &&
        p.userId === normalizeId(userId)
    );

    if (index === -1) return null;

    localData.projects[index] = {
      ...localData.projects[index],
      ...updateData,
      updatedAt: new Date().toISOString()
    };

    saveLocalData();

    return localData.projects[index];
  },

  async delete(projectId, userId) {
    if (!projectId || !userId) {
      throw new Error('Project ID and User ID are required');
    }

    if (!isUsingFallback()) {
      return ProjectModel.findOneAndDelete({
        _id: projectId,
        userId
      });
    }

    const index = localData.projects.findIndex(
      p =>
        p._id === normalizeId(projectId) &&
        p.userId === normalizeId(userId)
    );

    if (index === -1) return null;

    const [deleted] = localData.projects.splice(index, 1);

    saveLocalData();

    return deleted;
  }
};

// ================= JOB REPOSITORY =================

const JobRepo = {
  async create(jobData) {
    if (!jobData.userId || !jobData.projectId) {
      throw new Error('User ID and Project ID are required for a job');
    }

    if (!isUsingFallback()) {
      const job = new JobModel(jobData);
      return job.save();
    }

    const newJob = {
      _id: generateId(),
      progress: 0,
      errorMessage: null,
      startedAt: null,
      completedAt: null,
      ...jobData,
      projectId: normalizeId(jobData.projectId),
      userId: normalizeId(jobData.userId),
      createdAt: new Date().toISOString()
    };

    localData.jobs.push(newJob);
    saveLocalData();

    return newJob;
  },

  async findByJobId(jobId, userId) {
    if (!jobId || !userId) {
      throw new Error('Job ID and User ID are required');
    }

    if (!isUsingFallback()) {
      return JobModel.findOne({
        jobId,
        userId
      });
    }

    return localData.jobs.find(
      j =>
        j.jobId === jobId &&
        j.userId === normalizeId(userId)
    ) || null;
  },

  async updateByJobId(jobId, updateData, userId) {
    if (!jobId || !userId) {
      throw new Error('Job ID and User ID are required');
    }

    if (!isUsingFallback()) {
      return JobModel.findOneAndUpdate(
        {
          jobId,
          userId
        },
        {
          $set: updateData
        },
        {
          new: true,
          runValidators: true
        }
      );
    }

    const index = localData.jobs.findIndex(
      j =>
        j.jobId === jobId &&
        j.userId === normalizeId(userId)
    );

    if (index === -1) return null;

    localData.jobs[index] = {
      ...localData.jobs[index],
      ...updateData
    };

    saveLocalData();

    return localData.jobs[index];
  }
};

module.exports = {
  UserRepo,
  ProjectRepo,
  JobRepo
};
