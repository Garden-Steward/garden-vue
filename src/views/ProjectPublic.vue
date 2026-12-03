<script setup>
import { storeToRefs } from 'pinia';
import { useRoute, useRouter } from 'vue-router';
import { useProjectsStore, useGardensStore, useAuthStore, useAlertStore } from '@/stores';
import { isProjectVisibleTo } from '@/_config/GardenConfig';
import { computed, ref, onMounted } from 'vue';
import { getImageOrDefault } from '@/helpers/image-utils';
import Gallery from '@/components/Gallery.vue';
import LeafletMap from '@/components/LeafletMap.vue';
import { renderMarkdown } from '@/helpers/safe-html';
import ExpressInterest from '@/components/modals/ExpressInterest.vue';

const route = useRoute();
const router = useRouter();
const projectsStore = useProjectsStore();
const gardensStore = useGardensStore();

const authStore = useAuthStore();
const alertStore = useAlertStore();

const { project } = storeToRefs(projectsStore);
const { garden } = storeToRefs(gardensStore);
const { user } = storeToRefs(authStore);

// Signed-in stewards can still follow a link to a pending pitch.
const viewerMaySee = computed(() => isProjectVisibleTo(project.value, user.value));

// A "Manage" link for the people who can edit this project: admins, or a
// manager of the parent garden (the garden is loaded via getSlug, which
// populates `managers`).
const isManager = computed(() => {
  if (!garden.value?.managers || !user.value) return false;
  return garden.value.managers.some((m) => (m.id || m) === user.value.id);
});
const canManage = computed(() => authStore.isAdmin || isManager.value);

// Dark mode state - initialize from system preference
const getSystemPreference = () => {
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return false;
};

const isDarkMode = ref(false);

// Initialize dark mode from localStorage, or fall back to system preference
onMounted(() => {
  const savedTheme = localStorage.getItem('garden-public-theme');
  let shouldBeDark = false;
  
  if (savedTheme === 'dark' || savedTheme === 'light') {
    shouldBeDark = savedTheme === 'dark';
  } else {
    shouldBeDark = getSystemPreference();
  }
  
  isDarkMode.value = shouldBeDark;
  applyDarkMode(shouldBeDark);
});

// Apply dark mode class to html element (for Tailwind)
const applyDarkMode = (dark) => {
  if (dark) {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
};

// Toggle dark mode
const toggleDarkMode = () => {
  isDarkMode.value = !isDarkMode.value;
  applyDarkMode(isDarkMode.value);
  localStorage.setItem('garden-public-theme', isDarkMode.value ? 'dark' : 'light');
};

// Load project data
projectsStore.getSlug(route.params.projectSlug);

// Arrived from the confirmation email (?confirm=…&u=…&p=…[&g=1]).
const { confirm, u, p, g } = route.query;
if (confirm && u && p) {
  projectsStore.confirmInterest({ projectId: Number(p), token: String(confirm), userId: Number(u), joinGarden: g === '1' })
    .then((res) => {
      alertStore.success(res?.joinedGarden
        ? "Email verified. You're in, and following everything at this garden too."
        : "Email verified. You're in, and we'll keep you posted.");
    })
    .catch((err) => alertStore.error(err?.message || err || 'That link is invalid or has expired.'))
    .finally(() => router.replace({ query: {} }));
}

// Load garden data from route params (we have gardenSlug in the URL)
if (route.params.gardenSlug) {
  gardensStore.getSlug(route.params.gardenSlug);
}

// Get hero image for project
const projectHeroImage = computed(() => {
  if (!project.value?.hero_image) return null;

  const heroImage = project.value.hero_image;
  const imageUrl = heroImage.url ||
                   heroImage.formats?.medium?.url ||
                   heroImage.formats?.large?.url;

  return getImageOrDefault(imageUrl);
});

// Render description markdown
const renderedDescription = computed(() => {
  if (!project.value?.description) return '';
  return renderMarkdown(project.value.description);
});

// Format project dates
const formatProjectDate = (dateString) => {
  if (!dateString) return null;
  return new Date(dateString).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
};

// Get formatted date range text
const projectDateText = computed(() => {
  if (!project.value?.id) return '';

  const dateStart = project.value.date_start;
  const dateEnd = project.value.date_end;
  
  if (dateStart && dateEnd) {
    return `From ${formatProjectDate(dateStart)} to ${formatProjectDate(dateEnd)}`;
  } else if (dateStart) {
    return `Project started on ${formatProjectDate(dateStart)} and actively being worked on`;
  }
  
  return '';
});

// Get garden info for breadcrumb (from loaded garden or project data)
const gardenInfo = computed(() => {
  // Prefer loaded garden data if available
  if (garden.value?.id) {
    return {
      slug: garden.value.slug,
      title: garden.value.title
    };
  }

  // Fallback to project's garden relation
  const projectGarden = project.value?.garden;
  if (projectGarden && typeof projectGarden === 'object') {
    return {
      slug: projectGarden.slug,
      title: projectGarden.title
    };
  }

  return null;
});

// Check if gallery has images (similar to Gallery component logic)
const hasGalleryImages = computed(() => {
  const gallery = project.value?.featured_gallery;
  if (!Array.isArray(gallery)) return false;

  // Check if any images have valid URLs
  return gallery.some(img => {
    const url = img?.url || '';
    return url && url.trim() !== '';
  });
});

// ── Location map ──
// Projects carry exact latitude/longitude (public right-of-way sites like
// curb-cut bioswales), so we show a precise pin. Gardens may approximate their
// location for privacy; projects do not.
const projectCoordinates = computed(() => {
  const lat = project.value?.latitude;
  const lng = project.value?.longitude;
  if (lat == null || lng == null) return null;
  const la = parseFloat(lat);
  const lo = parseFloat(lng);
  if (!Number.isFinite(la) || !Number.isFinite(lo)) return null;
  return { latitude: la, longitude: lo };
});

const mapLocationTrackings = computed(() => {
  const c = projectCoordinates.value;
  if (!c) return [];
  return [{ latitude: c.latitude, longitude: c.longitude, label: project.value?.title || 'Project Location' }];
});

const showProjectMap = computed(() =>
  !!project.value?.id && !!projectCoordinates.value && mapLocationTrackings.value.length > 0
);

// Get related volunteer days/events
const relatedVolunteerDays = computed(() => {
  const relatedEvents = project.value?.related_events;
  if (!Array.isArray(relatedEvents)) return [];

  const normalized = relatedEvents.map(event => ({
    id: event.id,
    title: event.title,
    startDatetime: event.startDatetime,
    hero_image: event.hero_image
  })).filter(event => event.title); // Only include events with titles
  
  // Sort by most recent first (by startDatetime)
  return normalized.sort((a, b) => {
    const dateA = a.startDatetime ? new Date(a.startDatetime).getTime() : 0;
    const dateB = b.startDatetime ? new Date(b.startDatetime).getTime() : 0;
    return dateB - dateA; // Most recent first
  });
});

// Number of volunteer days to display
const visibleVolunteerDaysCount = ref(3);

// Get visible volunteer days (first N)
const visibleVolunteerDays = computed(() => {
  return relatedVolunteerDays.value.slice(0, visibleVolunteerDaysCount.value);
});

// Check if there are more volunteer days to load
const hasMoreVolunteerDays = computed(() => {
  return relatedVolunteerDays.value.length > visibleVolunteerDaysCount.value;
});

// Load more volunteer days
const loadMoreVolunteerDays = () => {
  visibleVolunteerDaysCount.value += 3;
};

// Format event date and time
const formatEventDateTime = (dateString) => {
  if (!dateString) return '';
  return new Date(dateString).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

// Get event hero image
const getEventImage = (event) => {
  if (!event?.hero_image) return null;
  
  const heroImage = event.hero_image;
  const imageUrl = heroImage.url ||
                   heroImage.formats?.medium?.url;

  return getImageOrDefault(imageUrl);
};

// ── Interest ──
const showInterestModal = ref(false);
const togglingInterest = ref(false);

const relationIds = (rel) => {
  const arr = rel?.data || rel || [];
  return (Array.isArray(arr) ? arr : []).map((x) => x?.id ?? x);
};

const interestedCount = computed(() => relationIds(project.value?.interested).length);

// Signed out, "in" comes from this browser's record of a confirmed link.
const isInterested = computed(() =>
  user.value
    ? relationIds(project.value?.interested).includes(user.value.id)
    : projectsStore.hasAnonInterest(project.value?.id)
);
// Signed out, form sent but the email link not clicked yet.
const isPending = computed(() => !user.value && projectsStore.hasAnonPending(project.value?.id));
const interestLabel = computed(() =>
  isInterested.value ? "You're in" : isPending.value ? 'Check your email' : "I'm interested"
);

const handleInterest = () => {
  if (isInterested.value || isPending.value) return; // already in or waiting on the email link
  if (user.value) {
    toggleInterest();
  } else {
    showInterestModal.value = true;
  }
};

const toggleInterest = async () => {
  if (togglingInterest.value) return;
  togglingInterest.value = true;
  try {
    await projectsStore.toggleInterest(project.value.id);
  } catch (e) {
    // store surfaces its own error alert
  } finally {
    togglingInterest.value = false;
  }
};

// ── What to expect ──
const physicalWellnessLabel = computed(() => {
  const v = project.value?.physical_wellness;
  if (!v || v === 'none') return '';
  return ({ light: 'Light physical work', moderate: 'Moderate physical work', heavy: 'Heavy physical work' })[v] || '';
});

const goalLine = computed(() => {
  const vgoal = project.value?.volunteer_goal;
  if (vgoal) return `Starts once ~${vgoal} people are in (${interestedCount.value} so far)`;
  return project.value?.goal || '';
});

const hasExpectations = computed(() =>
  !!(goalLine.value || project.value?.time_commitment || physicalWellnessLabel.value)
);
</script>

<template>
  <div class="project-public-container">
    <!-- Dark Mode Toggle Button -->
    <button 
      @click="toggleDarkMode"
      class="dark-mode-toggle"
      :aria-label="isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'"
    >
      <i v-if="isDarkMode" class="fas fa-sun"></i>
      <i v-else class="fas fa-moon"></i>
    </button>

    <!-- Full Screen Content -->
    <div class="project-public-content">
      <!-- Garden Header -->
      <div v-if="gardenInfo" class="garden-header-section">
        <div class="garden-header-content">
          <router-link :to="`/gardens/${gardenInfo.slug}`" class="garden-header-back-link">
            <i class="fas fa-arrow-left"></i> Back
          </router-link>
          <h2 class="garden-header-title">{{ gardenInfo.title }}</h2>
        </div>
      </div>

      <div v-if="project?.id && !viewerMaySee" class="error-state">
        <p>This project hasn't been approved for the public site yet.</p>
      </div>

      <template v-else>
      <!-- Hero Image Strip -->
      <div v-if="projectHeroImage && project?.id" class="project-hero-strip">
        <img 
          :src="projectHeroImage" 
          :alt="project.title || 'Project Image'"
          class="hero-strip-image"
        />
      </div>

      <!-- Header -->
            <div v-if="project?.id" class="project-header">
              <h1 class="project-title">{{ project.title }}</h1>
              <p v-if="projectDateText" class="project-date-text">{{ projectDateText }}</p>
              <button
                type="button"
                class="project-interest-btn"
                :class="{ 'is-in': isInterested || isPending }"
                :disabled="togglingInterest"
                @click="handleInterest"
              >
                {{ interestLabel }}
                <span v-if="interestedCount" class="project-interest-count">{{ interestedCount }}</span>
              </button>
              <div class="interest-info-wrap">
                <i class="fas fa-circle-info interest-info-icon" tabindex="0" aria-label="What does I'm interested mean?"></i>
                <div class="interest-info-tip">
                  Saying you're interested means you'll hear about future volunteer days for this project. If it's still in early planning, you may get invited to a WhatsApp group to coordinate.
                </div>
              </div>
              <div v-if="hasExpectations" class="project-expectations">
                <span v-if="goalLine" class="expectation-chip">🎯 {{ goalLine }}</span>
                <span v-if="project.time_commitment" class="expectation-chip">⏱️ {{ project.time_commitment }}</span>
                <span v-if="physicalWellnessLabel" class="expectation-chip">💪 {{ physicalWellnessLabel }}</span>
              </div>
              <router-link
                v-if="canManage"
                :to="`/manage/project/${project.documentId}`"
                class="project-manage-link"
              >
                <i class="fas fa-pen"></i> Manage
              </router-link>
            </div>

      <!-- Description -->
      <section v-if="project?.description" class="project-section">
        <div class="section-content" v-html="renderedDescription"></div>
        <div v-if="gardenInfo" class="description-back-button">
          <router-link :to="`/gardens/${gardenInfo.slug}`" class="back-link-small">
            <i class="fas fa-arrow-left"></i> Back to {{ gardenInfo.title }}
          </router-link>
        </div>
      </section>

      <!-- Location Map -->
      <section v-if="showProjectMap" class="project-section">
        <h2 class="section-title">Location</h2>
        <div class="project-map-container">
          <LeafletMap
            :location-trackings="mapLocationTrackings"
            :center-coordinates="projectCoordinates"
          />
        </div>
      </section>

      <!-- Volunteer Days Section -->
      <section v-if="relatedVolunteerDays.length > 0" class="project-section">
        <h2 class="section-title">Volunteer Days worked on:</h2>
        <div class="volunteer-days-list">
          <router-link
            v-for="event in visibleVolunteerDays"
            :key="event.id"
            :to="`/d/${event.id}`"
            class="volunteer-day-item"
          >
            <div class="volunteer-day-content">
              <div class="volunteer-day-info">
                <h3 class="volunteer-day-title">{{ event.title }}</h3>
                <p class="volunteer-day-date">{{ formatEventDateTime(event.startDatetime) }}</p>
              </div>
              <div v-if="getEventImage(event)" class="volunteer-day-image">
                <img 
                  :src="getEventImage(event)" 
                  :alt="event.title || 'Event image'"
                  class="volunteer-day-thumbnail"
                />
              </div>
            </div>
          </router-link>
        </div>
        <div v-if="hasMoreVolunteerDays" class="load-more-container">
          <button
            @click="loadMoreVolunteerDays"
            class="load-more-button"
          >
            Load More
          </button>
        </div>
      </section>

      <!-- Featured Gallery -->
      <section v-if="hasGalleryImages" class="project-section">
        <Gallery 
          :gallery="project.featured_gallery"
          title="Project Gallery"
          :photo-album-url="project.photo_album_url"
        />
      </section>

      <!-- Garden Link -->
            <section v-if="garden?.id" class="project-section garden-link-section">
              <p class="garden-link-text">
                This project is part of 
                <router-link 
                  :to="`/gardens/${garden.slug}`"
                  class="garden-link"
                >
                  {{ garden.title }}
                </router-link>
              </p>
            </section>

            <!-- Bottom interest CTA -->
            <section v-if="project?.id" class="project-section project-bottom-cta">
              <p class="project-bottom-cta__text">
                Interested in getting involved? Sound the call and we'll keep you posted when a workday is announced.
              </p>
              <button
                type="button"
                class="project-interest-btn project-interest-btn--lg"
                :class="{ 'is-in': isInterested || isPending }"
                :disabled="togglingInterest"
                @click="handleInterest"
              >
                {{ interestLabel }}
                <span v-if="interestedCount" class="project-interest-count">{{ interestedCount }}</span>
              </button>
            </section>

            </template>

      <!-- Loading State -->
      <div v-if="project.loading" class="loading-state">
        <div class="spinner-border spinner-border-sm"></div>
        <p>Loading project information...</p>
      </div>

      <!-- Error State -->
            <div v-if="project.error" class="error-state">
              <p>Error loading project: {{ project.error }}</p>
            </div>
          </div>
        </div>

        <ExpressInterest
          v-model="showInterestModal"
          :project-id="project?.id"
          :project-title="project?.title"
          :garden-title="project?.garden?.title || ''"
          :goal-line="goalLine"
          :time-commitment="project?.time_commitment"
          :physical-wellness="physicalWellnessLabel"
        />
      </template>

<style>
/* Full-screen container - takes over entire viewport */
.project-public-container {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  overflow-y: auto;
  background-color: #ffffff;
  color: #1a1a1a;
  transition: background-color 0.3s ease, color 0.3s ease;
  z-index: 10000;
  margin: 0;
  padding: 0;
}

/* Dark mode styles */
.dark .project-public-container {
  background-color: #2d3e26;
  color: #f5f5f5;
}

/* Dark mode toggle button */
.dark-mode-toggle {
  position: fixed;
  top: 80px;
  right: 20px;
  z-index: 100000;
  width: 50px;
  height: 50px;
  border-radius: 50%;
  border: 2px solid #8aa37c;
  background-color: #ffffff;
  color: #8aa37c;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 20px;
  transition: all 0.3s ease;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
}

.dark-mode-toggle:hover {
  background-color: #8aa37c;
  color: #ffffff;
  transform: scale(1.1);
}

.dark .dark-mode-toggle {
  background-color: #1a1a1a;
  border-color: #8aa37c;
  color: #8aa37c;
}

.dark .dark-mode-toggle:hover {
  background-color: #8aa37c;
  color: #ffffff;
}

/* Full screen content wrapper */
.project-public-content {
  min-height: 100vh;
  padding: 80px 30px 40px;
  max-width: 768px;
  margin: 0 auto;
  transition: all 0.3s ease;
}

/* Location map card */
.project-map-container {
  height: 280px;
  width: 100%;
  border-radius: 12px;
  overflow: hidden;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08);
}

/* Discreet "Manage" link (admins + garden managers only) */
.project-manage-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 18px;
  font-size: 0.9rem;
  font-weight: 600;
  color: #2d4a2e;
  text-decoration: none !important;
  border: 1px solid rgba(138, 163, 124, 0.5);
  border-radius: 8px;
  padding: 6px 14px;
  transition: background-color 0.15s ease;
}
.project-manage-link:hover {
  background-color: rgba(138, 163, 124, 0.15);
}
.dark .project-manage-link {
  color: #eaf2e6;
  border-color: rgba(138, 163, 124, 0.7);
}
.dark .project-manage-link:hover {
  background-color: rgba(138, 163, 124, 0.22);
  color: #ffffff;
}

/* Garden Header Section */
.garden-header-section {
  margin-bottom: 40px;
  padding: 16px 20px;
  background-color: #f7f1e3;
  border-radius: 12px;
  border-bottom: 1px solid rgba(138, 163, 124, 0.2);
  position: relative;
}

.garden-header-content {
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
}

.garden-header-back-link {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 1rem;
  color: #4a4a4a;
  text-decoration: none;
  transition: all 0.3s ease;
  font-weight: 500;
  white-space: nowrap;
  position: absolute;
  left: 0;
}

.garden-header-back-link:hover {
  color: #8aa37c;
  text-decoration: underline;
}

.garden-header-back-link i {
  font-size: 0.9em;
}

.dark .garden-header-back-link {
  color: #f5f5f5;
  }

.dark .garden-header-back-link:hover {
  color: #8aa37c;
}

.garden-header-title {
  font-size: 2rem;
  font-weight: 600;
  color: #1a1a1a;
  margin: 0;
  text-align: center;
  transition: color 0.3s ease;
}

.dark .garden-header-title {
  color: #f5f5f5;
}

.dark .garden-header-section {
  background-color: rgba(0, 0, 0, 0.25);
  border-bottom-color: rgba(138, 163, 124, 0.3);
}

/* Hero Image Strip - horizontal, cropped from top/bottom, centered */
.project-hero-strip {
  width: 100%;
  margin-bottom: 40px;
  border-radius: 16px;
  overflow: hidden;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.1);
  transition: all 0.3s ease;
}

.dark .project-hero-strip {
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
}

.hero-strip-image {
  width: 100%;
  height: 400px;
  object-fit: cover;
  object-position: center;
  display: block;
}

/* Header */
.project-header {
  text-align: center;
  margin-bottom: 60px;
}

.project-title {
  font-size: 3.5rem;
  font-weight: 700;
  margin-bottom: 20px;
  line-height: 1.2em;
  color: #1a1a1a;
  transition: color 0.3s ease;
}

.dark .project-title {
  color: #f5f5f5;
}

.project-date-text {
  font-size: 1.1rem;
  color: #666;
  font-style: italic;
  margin-top: -10px;
  margin-bottom: 0;
  transition: color 0.3s ease;
}

.dark .project-date-text {
  color: #c0c0c0;
}

/* Interest button */
.project-interest-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  margin-top: 24px;
  padding: 0.7rem 1.8rem;
  border-radius: 999px;
  border: 2px solid #86b153;
  background-color: #86b153;
  color: #14250f;
  font-weight: 700;
  font-size: 1.05rem;
  cursor: pointer;
  transition: background-color 0.2s ease, border-color 0.2s ease, transform 0.1s ease;
}
.project-interest-btn:hover:not(:disabled) {
  background-color: #97c264;
  border-color: #97c264;
  transform: translateY(-1px);
}
.project-interest-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.project-interest-btn.is-in {
  background-color: #d7e8c8;
  border-color: #8aa37c;
  color: #2f5233;
}

/* Dark mode: make the interest button pop against #2d3e26 bg */
.dark .project-interest-btn {
  background-color: #8aa37c;
  border-color: #8aa37c;
  color: #14250f;
}
.dark .project-interest-btn:hover:not(:disabled) {
  background-color: #9bb88d;
  border-color: #9bb88d;
}
.dark .project-interest-btn.is-in {
  background-color: #b8d4a8;
  border-color: #8aa37c;
  color: #14250f;
}
.project-interest-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.5rem;
  height: 1.5rem;
  padding: 0 0.4rem;
  border-radius: 999px;
  background-color: rgba(20, 37, 15, 0.18);
  font-size: 0.85rem;
  font-weight: 700;
}
.dark .project-interest-count {
  background-color: rgba(20, 37, 15, 0.35);
}
.project-interest-btn--lg {
  padding: 0.9rem 2.4rem;
  font-size: 1.15rem;
}

/* Interest info tooltip */
.interest-info-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
  margin-top: 10px;
}
.interest-info-icon {
  font-size: 1.05rem;
  color: #8aa37c;
  cursor: pointer;
  transition: color 0.2s ease;
  padding: 2px;
}
.interest-info-wrap:hover .interest-info-icon,
.interest-info-icon:focus {
  color: #5c7a50;
}
.dark .interest-info-icon {
  color: #8aa37c;
}
.dark .interest-info-wrap:hover .interest-info-icon,
.dark .interest-info-icon:focus {
  color: #b8d4a8;
}
.interest-info-tip {
  position: absolute;
  bottom: calc(100% + 10px);
  left: 50%;
  transform: translateX(-50%);
  width: 280px;
  padding: 14px 18px;
  border-radius: 12px;
  background-color: #1a1a1a;
  color: #f5f5f5;
  font-size: 0.85rem;
  line-height: 1.5;
  font-weight: 400;
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.25);
  opacity: 0;
  visibility: hidden;
  transition: opacity 0.2s ease, visibility 0.2s ease;
  pointer-events: none;
  z-index: 100000;
}
.interest-info-tip::after {
  content: '';
  position: absolute;
  top: 100%;
  left: 50%;
  transform: translateX(-50%);
  border: 6px solid transparent;
  border-top-color: #1a1a1a;
}
.interest-info-wrap:hover .interest-info-tip,
.interest-info-icon:focus + .interest-info-tip {
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
}
.dark .interest-info-tip {
  background-color: #f7f1e3;
  color: #1a1a1a;
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.5);
}
.dark .interest-info-tip::after {
  border-top-color: #f7f1e3;
}

/* Bottom CTA */
.project-bottom-cta {
  text-align: center;
}
.project-bottom-cta__text {
  font-size: 1.1rem;
  line-height: 1.6;
  color: #4a4a4a;
  max-width: 560px;
  margin: 0 auto 8px;
}
.dark .project-bottom-cta__text {
  color: #c0c0c0;
}

.project-blurb {
  font-size: 1.25rem;
  line-height: 1.6;
  color: #4a4a4a;
  max-width: 1000px;
  margin: 0 auto;
  transition: color 0.3s ease;
}

.dark .project-blurb {
  color: #f5f5f5;
  }

/* Sections */
.project-section {
  background-color: #f7f1e3;
  border-radius: 16px;
  padding: 40px 50px;
  margin-bottom: 30px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.05);
  transition: all 0.3s ease;
}

.dark .project-section {
  background-color: rgba(0, 0, 0, 0.35);
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
}

.section-title {
  font-size: 1.75rem;
  font-weight: 300;
  font-family: Georgia, "Times New Roman", Times, serif;
  margin-bottom: 24px;
  color: #1a1a1a;
  transition: color 0.3s ease;
}

.dark .section-title {
  color: #f5f5f5;
}

.section-content {
  font-size: 1.1rem;
  line-height: 1.8;
  color: #4a4a4a;
  transition: color 0.3s ease;
  word-wrap: break-word;
  overflow-wrap: break-word;
  max-width: 100%;
}

.dark .section-content {
  color: #ffffff;
}

/* Markdown content styling */
.section-content :deep(h1),
.section-content :deep(h2),
.section-content :deep(h3),
.section-content :deep(h4),
.section-content :deep(h5),
.section-content :deep(h6) {
  font-weight: 700;
  margin-top: 1.5em;
  margin-bottom: 0.75em;
  line-height: 1.2;
  color: #1a1a1a;
  transition: color 0.3s ease;
}

.dark .section-content :deep(h1),
.dark .section-content :deep(h2),
.dark .section-content :deep(h3),
.dark .section-content :deep(h4),
.dark .section-content :deep(h5),
.dark .section-content :deep(h6) {
  color: #f5f5f5;
}

.section-content :deep(h1) {
  font-size: 2em;
  margin-top: 1em;
}

.section-content :deep(h2) {
  font-size: 1.75em;
}

.section-content :deep(h3) {
  font-size: 1.5em;
}

.section-content :deep(h4) {
  font-size: 1.25em;
}

.section-content :deep(p) {
  margin-bottom: 1em;
}

.section-content :deep(strong),
.section-content :deep(b) {
  font-weight: 700;
  color: #1a1a1a;
}

.dark .section-content :deep(strong),
.dark .section-content :deep(b) {
  color: #f5f5f5;
}

.section-content :deep(ul),
.section-content :deep(ol) {
  margin: 1em 0;
  padding-left: 2em;
}

.section-content :deep(li) {
  margin-bottom: 0.5em;
}

.section-content :deep(ul) {
  list-style-type: disc;
}

.section-content :deep(ol) {
  list-style-type: decimal;
}

.section-content :deep(blockquote) {
  border-left: 4px solid #8aa37c;
  padding-left: 1em;
  margin: 1em 0;
  font-style: italic;
  color: #666;
}

.dark .section-content :deep(blockquote) {
  border-left-color: #8aa37c;
  color: #999;
}

.section-content :deep(em),
.section-content :deep(i) {
  font-style: italic;
}

.section-content :deep(code) {
  background-color: rgba(0, 0, 0, 0.05);
  padding: 0.2em 0.4em;
  border-radius: 3px;
  font-family: monospace;
  font-size: 0.9em;
}

.dark .section-content :deep(code) {
  background-color: rgba(255, 255, 255, 0.1);
}

.section-content :deep(pre) {
  background-color: rgba(0, 0, 0, 0.05);
  padding: 1em;
  border-radius: 8px;
  overflow-x: auto;
  margin: 1em 0;
}

.dark .section-content :deep(pre) {
  background-color: rgba(255, 255, 255, 0.05);
}

.section-content :deep(pre code) {
  background-color: transparent;
  padding: 0;
}

.section-content :deep(a) {
  color: #8aa37c;
  text-decoration: underline;
  transition: color 0.3s ease;
}

.section-content :deep(a:hover) {
  color: #6c8a6a;
}

.dark .section-content :deep(a) {
  color: #8aa37c;
}

.dark .section-content :deep(a:hover) {
  color: #a5c499;
}

.section-content :deep(hr) {
  border: none;
  border-top: 1px solid #ddd;
  margin: 2em 0;
}

.dark .section-content :deep(hr) {
  border-top-color: #555;
}

/* Garden Link Section */
.garden-link-section {
  text-align: center;
  background: linear-gradient(135deg, rgba(138, 163, 124, 0.1) 0%, rgba(138, 163, 124, 0.05) 100%);
}

.dark .garden-link-section {
  background: linear-gradient(135deg, rgba(138, 163, 124, 0.2) 0%, rgba(138, 163, 124, 0.1) 100%);
}

.garden-link-text {
  font-size: 1.1rem;
  color: #4a4a4a;
  transition: color 0.3s ease;
}

.dark .garden-link-text {
  color: #f5f5f5;
  }

.garden-link {
  color: #8aa37c;
  text-decoration: none;
  font-weight: 600;
  transition: color 0.3s ease;
}

.garden-link:hover {
  color: #6c8a6a;
  text-decoration: underline;
}

.dark .garden-link {
  color: #8aa37c;
}

.dark .garden-link:hover {
  color: #a5c499;
}

/* Volunteer Days Section */
.volunteer-days-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-top: 20px;
}

.volunteer-day-item {
  display: block;
  text-decoration: none;
  color: inherit;
  transition: all 0.3s ease;
  border: 1px solid rgba(138, 163, 124, 0.2);
  border-radius: 8px;
  padding: 16px;
  background-color: rgba(255, 255, 255, 0.5);
}

.volunteer-day-item:hover {
  background-color: rgba(138, 163, 124, 0.1);
  border-color: rgba(138, 163, 124, 0.4);
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(138, 163, 124, 0.2);
}

.dark .volunteer-day-item {
  background-color: rgba(210, 188, 155, 0.1);
  border-color: rgba(138, 163, 124, 0.3);
}

.dark .volunteer-day-item:hover {
  background-color: rgba(138, 163, 124, 0.15);
  border-color: rgba(138, 163, 124, 0.5);
}

.volunteer-day-content {
  display: flex;
  align-items: center;
  gap: 16px;
}

.volunteer-day-info {
  flex: 1;
  min-width: 0;
}

.volunteer-day-title {
  font-size: 1.1rem;
  font-weight: 600;
  margin: 0 0 8px 0;
  color: #2c3e2d;
  line-height: 1.4;
}

.dark .volunteer-day-title {
  color: #d2bc9b;
}

.volunteer-day-date {
  font-size: 0.95rem;
  margin: 0;
  color: #666;
  line-height: 1.4;
}

.dark .volunteer-day-date {
  color: #999;
}

.volunteer-day-image {
  flex-shrink: 0;
  width: 80px;
  height: 80px;
  border-radius: 6px;
  overflow: hidden;
  background-color: #f0f0f0;
}

.dark .volunteer-day-image {
  background-color: rgba(210, 188, 155, 0.2);
}

.volunteer-day-thumbnail {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* Load More Button */
.load-more-container {
  margin-top: 24px;
  text-align: center;
}

.load-more-button {
  padding: 12px 32px;
  background-color: #8aa37c;
  color: #ffffff;
  border: none;
  border-radius: 8px;
  font-size: 1rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.3s ease;
  box-shadow: 0 2px 8px rgba(138, 163, 124, 0.2);
}

.load-more-button:hover {
  background-color: #6c8a6a;
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(138, 163, 124, 0.3);
}

.load-more-button:active {
  transform: translateY(0);
}

.dark .load-more-button {
  background-color: #8aa37c;
  color: #ffffff;
}

.dark .load-more-button:hover {
  background-color: #a5c499;
}

/* Small back button in description */
.description-back-button {
  margin-top: 30px;
  padding-top: 20px;
  border-top: 1px solid rgba(138, 163, 124, 0.2);
}

.dark .description-back-button {
  border-top-color: rgba(138, 163, 124, 0.3);
}

.back-link-small {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.9rem;
  color: #8aa37c;
  text-decoration: none;
  transition: all 0.3s ease;
  font-weight: 500;
}

.back-link-small:hover {
  color: #6c8a6a;
  text-decoration: underline;
}

.back-link-small i {
  font-size: 0.85em;
}

.dark .back-link-small {
  color: #8aa37c;
}

.dark .back-link-small:hover {
  color: #a5c499;
}

/* Loading State */
.loading-state {
  text-align: center;
  padding: 60px 20px;
  color: #4a4a4a;
}

.dark .loading-state {
  color: #f5f5f5;
  }

/* Error State */
.error-state {
  background-color: rgba(239, 68, 68, 0.1);
  border: 1px solid rgba(239, 68, 68, 0.3);
  border-radius: 8px;
  padding: 20px;
  margin: 20px auto;
  max-width: 600px;
  color: #dc2626;
}

.dark .error-state {
  background-color: rgba(239, 68, 68, 0.2);
  color: #fca5a5;
}

/* Responsive adjustments */
@media (max-width: 768px) {
  .project-title {
    font-size: 2.5rem;
  }
  
  .project-blurb {
    font-size: 1.1rem;
  }
  
  .project-section {
    padding: 24px;
  }
  
  .project-public-content {
    padding: 60px 15px 30px;
  }
  
  .dark-mode-toggle {
    display: none;
  }

  .hero-strip-image {
    height: 250px;
  }

  .garden-header-content {
    flex-direction: column;
    align-items: center;
    gap: 15px;
  }

  .garden-header-back-link {
    position: static;
    align-self: flex-start;
  }

  .garden-header-title {
    font-size: 1.5rem;
    text-align: center;
  }
}

@media (max-width: 480px) {
  .project-title {
    font-size: 2rem;
  }
  
  .section-title {
    font-size: 1.5rem;
  }
}

.project-expectations {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.75rem;
}
.expectation-chip {
  padding: 0.3rem 0.7rem;
  border-radius: 999px;
  font-size: 0.85rem;
  background: rgba(138, 163, 124, 0.18);
  color: #1a2617;
}
html.dark .expectation-chip {
  background: rgba(167, 192, 128, 0.15);
  color: #f4f1e4;
}
</style>

