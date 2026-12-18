// Shared localStorage keys keep cart, favorites, reviews, and sign-in state consistent across pages.
const CART_KEY = "tastehub_cart";
const FAVORITES_KEY = "tastehub_favorites";
const REVIEWS_KEY = "tastehub_reviews";
const SELECTED_DISH_KEY = "tastehub_selected_dish";
const AUTH_SESSION_KEY = "tastehub_auth_session";
const AUTH_ACCOUNTS_KEY = "tastehub_auth_accounts";
const DISCOUNTED_DISH_IDS = new Set(["ramen", "sushi"]);
const DISCOUNT_PERCENT = 28;
// Static nutrition values are keyed by the dish IDs used by menu cards and detail links.
const NUTRITION_BY_DISH = {
  "terk-kreoung": { calories: 460, protein: 28, carbs: 56, fat: 12, sodium: 850 },
  "kuy-teav": { calories: 420, protein: 24, carbs: 60, fat: 8, sodium: 1050 },
  "beef-lok-lak": { calories: 520, protein: 34, carbs: 48, fat: 19, sodium: 900 },
  "fish-amok": { calories: 410, protein: 31, carbs: 35, fat: 16, sodium: 720 },
  "udon": { calories: 480, protein: 18, carbs: 75, fat: 12, sodium: 1200 },
  "tempura": { calories: 520, protein: 15, carbs: 54, fat: 27, sodium: 900 },
  "takoyaki": { calories: 430, protein: 19, carbs: 48, fat: 18, sodium: 960 },
  "sushi": { calories: 420, protein: 20, carbs: 62, fat: 9, sodium: 780 },
  "ramen": { calories: 650, protein: 28, carbs: 78, fat: 24, sodium: 1600 },
  "chicken-katsu": { calories: 680, protein: 35, carbs: 62, fat: 30, sodium: 1100 },
  "dumplings": { calories: 450, protein: 21, carbs: 52, fat: 17, sodium: 950 },
  "tteokbokki": { calories: 520, protein: 11, carbs: 95, fat: 8, sodium: 1300 },
  "kimbap": { calories: 430, protein: 16, carbs: 64, fat: 12, sodium: 800 },
  "hobakjuk": { calories: 250, protein: 4, carbs: 58, fat: 1, sodium: 160 },
  "gamjatang": { calories: 580, protein: 38, carbs: 30, fat: 34, sodium: 1400 },
  "classic-lemonade": { calories: 130, protein: 0, carbs: 33, fat: 0, sodium: 15 },
  "watermelon-lemonade": { calories: 145, protein: 0, carbs: 36, fat: 0, sodium: 15 },
  "raspberry-lemonade": { calories: 150, protein: 0, carbs: 38, fat: 0, sodium: 10 },
  "peach-lemonade": { calories: 155, protein: 0, carbs: 39, fat: 0, sodium: 10 },
  "passion-fruit-lemonade": { calories: 160, protein: 0, carbs: 40, fat: 0, sodium: 10 },
  "mango-lemonade": { calories: 165, protein: 0, carbs: 42, fat: 0, sodium: 10 },
  "lychee-lemonade": { calories: 158, protein: 0, carbs: 40, fat: 0, sodium: 12 },
  "green-apple-lemonade": { calories: 150, protein: 0, carbs: 38, fat: 0, sodium: 15 }
};
function resolveAuthApiBase() {
  // Allow an explicit API URL; otherwise use the local development server on port 5501.
  if (window.TASTEHUB_AUTH_API_BASE) {
    return String(window.TASTEHUB_AUTH_API_BASE).replace(/\/+$/, "");
  }
  if (window.location.protocol === "file:" || !window.location.hostname) {
    return "http://127.0.0.1:5501";
  }
  return `${window.location.protocol}//${window.location.hostname}:5501`;
}
const AUTH_API_BASE = resolveAuthApiBase();
function readJsonStorage(key, fallback) {
  // Invalid or missing browser data falls back instead of breaking the page.
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}
function writeJsonStorage(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}
if (window.location.pathname.split("/").pop() === "Detailpape.html") {
  if ("scrollRestoration" in window.history) window.history.scrollRestoration = "manual";
  const resetDetailScroll = () => {
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => window.scrollTo(0, 0)));
  };
  window.addEventListener("pageshow", resetDetailScroll);
  window.addEventListener("load", resetDetailScroll, { once: true });
}

function normalizeProductName(name) {
  return typeof name === "string" ? name.trim().replace(/\s+/g, " ").toLocaleLowerCase() : "";
}

function mergeCartItems(items) {
  // Older cart entries with the same ID or normalized name are combined before use.
  const mergedItems = [];
  items.forEach(item => {
    if (!item || typeof item !== "object") return;
    const nameKey = normalizeProductName(item.name);
    const quantity = Number(item.qty);
    const safeQuantity = Number.isFinite(quantity) && quantity > 0 ? quantity : 1;
    const matchingItem = mergedItems.find(existing =>
      (item.id && existing.id === item.id) ||
      (nameKey && normalizeProductName(existing.name) === nameKey)
    );
    if (matchingItem) {
      matchingItem.qty += safeQuantity;
    } else {
      mergedItems.push({ ...item, qty: safeQuantity });
    }
  });
  return mergedItems;
}
function getCart() {
  const cart = readJsonStorage(CART_KEY, []);
  return Array.isArray(cart) ? mergeCartItems(cart) : [];
}
function saveCart(cart) {
  // All cart writes refresh the navigation badge immediately.
  writeJsonStorage(CART_KEY, cart);
  updateBadge();
}
function addToCart(item, qty = 1) {
  const safeQty = Math.max(1, Number(qty) || 1);
  const cart = getCart();
  const found = cart.find(i => i.id === item.id);
  if (found) found.qty = (Number(found.qty) || 0) + safeQty;
  else cart.push({ ...item, qty: safeQty });
  saveCart(cart);
}
function updateQty(id, delta) {
  const cart = getCart().map(i =>
    i.id === id ? { ...i, qty: Math.max(1, (Number(i.qty) || 1) + delta) } : i
  );
  saveCart(cart);
}
function removeFromCart(id) {
  saveCart(getCart().filter(i => i.id !== id));
}
function getTotals() {
  // Subtotal uses listed prices; discounts are subtracted before adding the delivery fee.
  const cart = getCart();
  const subtotal = cart.reduce((sum, item) => sum + Number(item.price || 0) * Number(item.qty || 0), 0);
  const discount = cart.reduce((sum, item) =>
    sum + (Number(item.price || 0) - getUnitPrice(item)) * Number(item.qty || 0), 0
  );
  const delivery = subtotal > 0 ? 1 : 0;
  return { subtotal, discount, delivery, total: subtotal - discount + delivery };
}
function updateBadge() {
  const cart = getCart();
  // The badge counts distinct dishes; the accessible label also reports total quantity.
  const distinctCount = cart.length;
  const totalQty = cart.reduce((sum, item) => sum + (Number(item.qty) || 0), 0);
  document.querySelectorAll(".cart-link").forEach(link => {
    const badge = link.querySelector(".badge");
    if (badge) badge.textContent = distinctCount;
    link.setAttribute("aria-label", `View cart with ${distinctCount} different ${distinctCount === 1 ? "dish" : "dishes"} (${totalQty} total)`);
  });
}
function getFavorites() {
  const favorites = readJsonStorage(FAVORITES_KEY, []);
  return Array.isArray(favorites) ? favorites : [];
}
function getDishFromCard(card) {
  // Read a dish's canonical ID, price, image, and category from its menu-card data attributes.
  if (!card) return null;
  const addButton = card.querySelector("[data-add]");
  const image = card.querySelector("img");
  if (!addButton || !image) return null;

  const price = parseFloat(addButton.dataset.price);
  return {
    id: addButton.dataset.id,
    name: addButton.dataset.name,
    price: Number.isFinite(price) ? price : 0,
    img: addButton.dataset.img || image.getAttribute("src"),
    category: card.dataset.category || ""
  };
}
function getDiscountPercent(dish) {
  return dish && DISCOUNTED_DISH_IDS.has(dish.id) ? DISCOUNT_PERCENT : 0;
}
function getUnitPrice(dish) {
  const basePrice = Number(dish?.price || 0);
  const discountPercent = getDiscountPercent(dish);
  return discountPercent
    ? Math.round(basePrice * (1 - discountPercent / 100) * 100) / 100
    : basePrice;
}
function renderPrice(element, dish) {
  // Build discounted price labels as elements rather than injecting dish data as HTML.
  if (!element || !dish) return;
  const basePrice = Number(dish.price || 0);
  const discountPercent = getDiscountPercent(dish);
  if (!discountPercent) {
    element.textContent = `$${basePrice.toFixed(2)}`;
    return;
  }

  const original = document.createElement("span");
  original.className = "old-price";
  original.textContent = `$${basePrice.toFixed(2)}`;

  const discounted = document.createElement("span");
  discounted.className = "sale-price";
  discounted.textContent = `$${getUnitPrice(dish).toFixed(2)}`;

  const badge = document.createElement("span");
  badge.className = "discount-tag";
  badge.textContent = `${discountPercent}% OFF`;
  element.replaceChildren(original, discounted, badge);
}

function updateDishPriceDisplays() {
  document.querySelectorAll(".dish[data-category]").forEach(card => {
    const dish = getDishFromCard(card);
    if (dish) renderPrice(card.querySelector(".price"), dish);
  });
}

function updateFavoriteUI() {
  // Keep the favorite count and every heart button in sync with saved favorite IDs.
  const favorites = getFavorites();
  const count = document.getElementById("favorite-count");
  if (count) {
    count.textContent = favorites.length;
    count.hidden = favorites.length === 0;
  }

  document.querySelectorAll("[data-favorite]").forEach(button => {
    const card = button.closest(".dish");
    const dish = button.dataset.id
      ? { id: button.dataset.id }
      : card && getDishFromCard(card);
    if (!dish) return;

    const isFavorite = favorites.some(item => item.id === dish.id);
    button.textContent = isFavorite ? "♥" : "♡";
    button.setAttribute("aria-pressed", String(isFavorite));
    button.setAttribute("aria-label", `${isFavorite ? "Remove" : "Add"} ${button.dataset.name || (card && card.dataset.name) || "dish"} ${isFavorite ? "from" : "to"} favorites`);
  });
}

/* --- LocalStorage Auth Helpers --- */
// These helpers provide a browser-local account/session path when the auth API is unavailable.
function getStoredAccounts() {
  const accounts = readJsonStorage(AUTH_ACCOUNTS_KEY, []);
  return Array.isArray(accounts) ? accounts : [];
}

function saveStoredAccounts(accounts) {
  writeJsonStorage(AUTH_ACCOUNTS_KEY, accounts);
}

function getLocalSession() {
  const session = readJsonStorage(AUTH_SESSION_KEY, null);
  return session && typeof session === "object" && session.email ? session : null;
}

function setLocalSession(user) {
  if (!user) {
    localStorage.removeItem(AUTH_SESSION_KEY);
    return;
  }
  const safeUser = {
    name: user.name || String(user.email).split("@")[0],
    email: String(user.email).trim().toLowerCase(),
    picture: user.picture || "",
    role: user.role === "admin" ? "admin" : "customer"
  };
  writeJsonStorage(AUTH_SESSION_KEY, safeUser);
}

function registerAccountLocal({ name, email, password }) {
  const normalizedEmail = email.trim().toLowerCase();
  const accounts = getStoredAccounts();
  if (accounts.some(acc => acc.email.toLowerCase() === normalizedEmail)) {
    throw new Error("An account with this email already exists. Please switch to Log in.");
  }
  const newAccount = {
    id: `acc_${Date.now()}`,
    name: name.trim(),
    email: normalizedEmail,
    password,
    picture: "",
    role: "customer"
  };
  accounts.push(newAccount);
  saveStoredAccounts(accounts);
  const publicUser = { name: newAccount.name, email: newAccount.email, picture: "", role: "customer" };
  setLocalSession(publicUser);
  return publicUser;
}

function loginAccountLocal({ email, password }) {
  const normalizedEmail = email.trim().toLowerCase();
  const accounts = getStoredAccounts();
  const match = accounts.find(
    acc => acc.email.toLowerCase() === normalizedEmail && acc.password === password
  );
  if (!match) {
    throw new Error("Invalid email or password.");
  }
  const publicUser = {
    name: match.name,
    email: match.email,
    picture: match.picture || "",
    role: match.role === "admin" ? "admin" : "customer"
  };
  setLocalSession(publicUser);
  return publicUser;
}

function logoutAccountLocal() {
  setLocalSession(null);
}

function updateProfileLocal(user, name) {
  const accounts = getStoredAccounts();
  const account = accounts.find(item =>
    (user.id && item.id === user.id) ||
    item.email.toLowerCase() === String(user.email).toLowerCase()
  );
  if (account) {
    account.name = name;
    saveStoredAccounts(accounts);
  }
  const updatedUser = { ...user, name };
  setLocalSession(updatedUser);
  return updatedUser;
}

async function updateAccountProfile(user, name) {
  // Prefer the API; only network-level fetch failures fall back to the local profile.
  let response;
  try {
    response = await fetch(`${AUTH_API_BASE}/api/auth/profile`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ name })
    });
  } catch (error) {
    if (error instanceof TypeError) return updateProfileLocal(user, name);
    throw error;
  }

  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new Error("The profile service returned an invalid response.");
  }
  if (!response.ok) {
    throw new Error(result.error || "Your profile could not be updated.");
  }
  if (!result.user) {
    throw new Error("The profile service did not return your updated profile.");
  }

  setLocalSession(result.user);
  return result.user;
}

async function getAuthSession() {
  // A 401 or unavailable API allows an existing browser-local session to be used.
  try {
    const response = await fetch(`${AUTH_API_BASE}/api/auth/session`, {
      credentials: "include",
      headers: { Accept: "application/json" }
    });
    if (response.status === 401) {
      return getLocalSession();
    }
    if (!response.ok) {
      throw new Error(`Authentication service returned ${response.status}.`);
    }
    const result = await response.json();
    if (result.user) {
      setLocalSession(result.user);
      return result.user;
    }
    return getLocalSession();
  } catch {
    return getLocalSession();
  }
}

function updateProfileUI(user) {
  // Shared avatar links adapt their destination and accessible text to the signed-in user.
  document.querySelectorAll(".avatar").forEach(profile => {
    profile.replaceChildren();
    if (user && user.picture) {
      const image = document.createElement("img");
      image.src = user.picture;
      image.alt = "";
      image.referrerPolicy = "no-referrer";
      profile.append(image);
    } else {
      profile.textContent = "👤";
    }

    profile.href = user ? "Profilepage.html" : "Loginpage.html?next=Profilepage.html";
    profile.title = user ? `${user.name} (${user.email})` : "Log in";
    profile.setAttribute("aria-label", user ? `Open profile for ${user.name}` : "Log in to view your profile");
  });
}

function redirectToLogin(page) {
  window.location.replace(`Loginpage.html?next=${encodeURIComponent(page)}`);
}

let profileEditorUser = null;

function initializeProfileEditor(user) {
  profileEditorUser = user;
  const button = document.getElementById("edit-profile-button");
  const form = document.getElementById("profile-edit-form");
  const nameInput = document.getElementById("profile-edit-name");
  const cancelButton = document.getElementById("cancel-profile-edit");
  const saveButton = document.getElementById("save-profile-edit");
  const message = document.getElementById("profile-edit-message");
  const error = document.getElementById("profile-edit-error");
  if (!button || !form || !nameInput || !cancelButton || !saveButton) return;

  nameInput.value = user.name || "";
  // Avoid attaching duplicate event handlers if profile initialization runs again.
  if (form.dataset.initialized) return;
  form.dataset.initialized = "true";

  button.addEventListener("click", () => {
    nameInput.value = profileEditorUser.name || "";
    message.textContent = "";
    error.textContent = "";
    form.hidden = false;
    nameInput.focus();
  });

  cancelButton.addEventListener("click", () => {
    form.hidden = true;
    nameInput.value = profileEditorUser.name || "";
    error.textContent = "";
    message.textContent = "";
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const name = nameInput.value.trim();
    if (name.length < 2 || name.length > 80) {
      error.textContent = "Your display name must be between 2 and 80 characters.";
      nameInput.focus();
      return;
    }

    saveButton.disabled = true;
    error.textContent = "";
    message.textContent = "";
    try {
      const updatedUser = await updateAccountProfile(profileEditorUser, name);
      profileEditorUser = updatedUser;
      updateProfileUI(updatedUser);
      renderAccountProfile(updatedUser);
      form.hidden = true;
      message.textContent = "Your profile has been updated.";
    } catch (exception) {
      console.error("Could not update the Yummy KH profile:", exception);
      error.textContent = exception.message || "Your profile could not be updated. Please try again.";
    } finally {
      saveButton.disabled = false;
    }
  });
}

function renderAccountProfile(user) {
  const content = document.getElementById("profile-content");
  if (!content) return;

  const name = user.name || user.email;
  const profileName = document.getElementById("profile-name");
  const profileEmail = document.getElementById("profile-email");
  const detailName = document.getElementById("profile-detail-name");
  const detailEmail = document.getElementById("profile-detail-email");
  const detailRole = document.getElementById("profile-detail-role");
  const loading = document.getElementById("profile-loading");

  if (profileName) profileName.textContent = name;
  if (profileEmail) profileEmail.textContent = user.email;
  if (detailName) detailName.textContent = name;
  if (detailEmail) detailEmail.textContent = user.email;
  if (detailRole) detailRole.textContent = user.role === "admin" ? "Admin" : "Customer";

  const avatar = document.getElementById("profile-image");
  if (avatar) {
    if (user.picture) {
      const image = document.createElement("img");
      image.src = user.picture;
      image.alt = "";
      image.referrerPolicy = "no-referrer";
      avatar.replaceChildren(image);
    } else {
      avatar.textContent = name.trim().split(/\s+/).slice(0, 2).map(part => part[0] || "").join("").toUpperCase();
    }
  }

  content.hidden = false;
  if (loading) loading.hidden = true;
  initializeProfileEditor(user);
}

async function initializeAuthentication() {
  // Checkout, payment, orders, and profile pages require a signed-in user.
  const protectedPages = ["Checkoutpage.html", "Paymentpage.html", "Orderpage.html", "Profilepage.html"];
  const page = window.location.pathname.split("/").pop();
  try {
    const user = await getAuthSession();
    updateProfileUI(user);
    if (protectedPages.includes(page) && !user) redirectToLogin(page);
    if (user && page === "Profilepage.html") renderAccountProfile(user);
  } catch (error) {
    console.error("Could not check the Yummy KH sign-in session:", error);
    const localUser = getLocalSession();
    updateProfileUI(localUser);
    if (protectedPages.includes(page) && !localUser) redirectToLogin(page);
    if (localUser && page === "Profilepage.html") renderAccountProfile(localUser);
  }
}

window.TasteHubAuth = {
  apiBase: AUTH_API_BASE,
  getSession: getAuthSession,
  registerLocal: registerAccountLocal,
  loginLocal: loginAccountLocal,
  updateProfile: updateAccountProfile,
  logoutLocal: logoutAccountLocal,
  setSessionLocal: setLocalSession
};

document.addEventListener("DOMContentLoaded", () => {
  const logoutButton = document.getElementById("logout-button");
  if (!logoutButton) return;

  logoutButton.addEventListener("click", async () => {
    const error = document.getElementById("profile-error");
    logoutButton.disabled = true;
    if (error) error.textContent = "";
    try {
      await fetch(`${AUTH_API_BASE}/api/auth/logout`, {
        method: "POST",
        credentials: "include",
        headers: { Accept: "application/json" }
      }).catch(() => null);
      logoutAccountLocal();
      window.location.replace("Mainpage.html");
    } catch (exception) {
      console.error("Could not sign out of Yummy KH:", exception);
      if (error) error.textContent = exception.message || "Could not sign out. Please try again.";
      logoutButton.disabled = false;
    }
  });
});

if (window.location.pathname.split("/").pop() !== "Loginpage.html") initializeAuthentication();

function saveSelectedDish(dish) {
  writeJsonStorage(SELECTED_DISH_KEY, dish);
}

// Delegated listeners support both static menu cards and cards rendered later by JavaScript.
// Any element with data-add adds that product to the cart.
document.addEventListener("click", e => {
  const btn = e.target.closest("[data-add]");
  if (!btn) return;
  e.preventDefault();
  addToCart({
    id: btn.dataset.id,
    name: btn.dataset.name,
    price: parseFloat(btn.dataset.price),
    img: btn.dataset.img
  });
  const original = btn.textContent;
  btn.textContent = "Added ✓";
  setTimeout(() => (btn.textContent = original), 1200);
});

document.addEventListener("click", e => {
  const promoLink = e.target.closest("[data-promo-dish]");
  if (promoLink) {
    const card = [...document.querySelectorAll(".dish[data-category]")].find(item =>
      getDishFromCard(item)?.id === promoLink.dataset.promoDish
    );
    const dish = card && getDishFromCard(card);
    if (dish) saveSelectedDish(dish);
    return;
  }

  const favoriteButton = e.target.closest("[data-favorite]");
  if (favoriteButton) {
    const card = favoriteButton.closest(".dish");
    const dish = favoriteButton.dataset.id
      ? {
          id: favoriteButton.dataset.id,
          name: favoriteButton.dataset.name,
          price: parseFloat(favoriteButton.dataset.price),
          img: favoriteButton.dataset.img
        }
      : card && getDishFromCard(card);
    if (!dish) return;

    const favorites = getFavorites();
    const existingIndex = favorites.findIndex(item => item.id === dish.id);
    if (existingIndex === -1) favorites.push(dish);
    else favorites.splice(existingIndex, 1);
    writeJsonStorage(FAVORITES_KEY, favorites);
    updateFavoriteUI();
    updateDishPriceDisplays();
    renderFavorites();
    e.preventDefault();
    e.stopPropagation();
    return;
  }

  const detailLink = e.target.closest("[data-open-dish]");
  if (detailLink) {
    const card = detailLink.closest(".dish");
    const dish = card && getDishFromCard(card);
    if (dish) saveSelectedDish(dish);
    return;
  }

  const dishCard = e.target.closest(".dish[data-category]");
  if (dishCard && !e.target.closest("button, a")) {
    const dish = getDishFromCard(dishCard);
    if (!dish) return;
    saveSelectedDish(dish);
    window.location.href = `Detailpape.html?id=${encodeURIComponent(dish.id)}`;
  }
});

function renderFavorites() {
  // Rebuild favorite cards from saved data so this page stays in sync after each toggle.
  const list = document.getElementById("favorite-items");
  const empty = document.getElementById("favorites-empty");
  if (!list) return;

  const favorites = getFavorites();
  list.replaceChildren();
  if (empty) empty.hidden = favorites.length > 0;

  favorites.forEach(dish => {
    const card = document.createElement("article");
    card.className = "dish card";
    card.dataset.category = dish.category || "";
    card.dataset.name = dish.name;

    const favoriteButton = document.createElement("button");
    favoriteButton.className = "favorite-toggle";
    favoriteButton.type = "button";
    favoriteButton.dataset.favorite = "";
    favoriteButton.dataset.id = dish.id;
    favoriteButton.dataset.name = dish.name;
    favoriteButton.dataset.price = dish.price;
    favoriteButton.dataset.img = dish.img;
    favoriteButton.setAttribute("aria-pressed", "true");
    favoriteButton.setAttribute("aria-label", `Remove ${dish.name} from favorites`);
    favoriteButton.textContent = "♥";
    card.append(favoriteButton);

    const detailUrl = `Detailpape.html?id=${encodeURIComponent(dish.id)}`;
    const imageLink = document.createElement("a");
    imageLink.href = detailUrl;
    imageLink.dataset.openDish = "";
    const image = document.createElement("img");
    image.src = dish.img;
    image.alt = dish.name;
    imageLink.append(image);
    card.append(imageLink);

    const title = document.createElement("h3");
    const titleLink = document.createElement("a");
    titleLink.href = detailUrl;
    titleLink.dataset.openDish = "";
    titleLink.textContent = dish.name;
    title.append(titleLink);
    card.append(title);

    const category = document.createElement("p");
    category.className = "muted";
    category.textContent = dish.category ? `${dish.category} cuisine` : "Favorite dish";
    card.append(category);

    const bottom = document.createElement("div");
    bottom.className = "dish-bottom";
    const price = document.createElement("span");
    price.className = "price";
    renderPrice(price, dish);
    bottom.append(price);

    const addButton = document.createElement("button");
    addButton.className = "btn";
    addButton.type = "button";
    addButton.dataset.add = "";
    addButton.dataset.id = dish.id;
    addButton.dataset.name = dish.name;
    addButton.dataset.price = dish.price;
    addButton.dataset.img = dish.img;
    addButton.textContent = "+ Add";
    bottom.append(addButton);
    card.append(bottom);
    list.append(card);
  });
  updateFavoriteUI();
  updateDishPriceDisplays();
}

function getDishReviews(dishId) {
  // Ignore malformed review records before displaying or calculating their ratings.
  const storedReviews = readJsonStorage(REVIEWS_KEY, {});
  if (!storedReviews || typeof storedReviews !== "object" || Array.isArray(storedReviews)) return [];
  const reviews = storedReviews[dishId];
  if (!Array.isArray(reviews)) return [];
  return reviews.filter(review =>
    review &&
    Number.isInteger(Number(review.rating)) &&
    Number(review.rating) >= 1 &&
    Number(review.rating) <= 5 &&
    typeof review.text === "string"
  );
}

function updateDetailRating(dish) {
  const rating = document.getElementById("detail-rating");
  if (!rating) return;
  const reviews = getDishReviews(dish.id);
  if (!reviews.length) {
    rating.textContent = "No reviews yet";
    return;
  }
  const average = reviews.reduce((sum, review) => sum + Number(review.rating), 0) / reviews.length;
  rating.textContent = `★ ${average.toFixed(1)} · ${reviews.length} ${reviews.length === 1 ? "review" : "reviews"}`;
}

function renderNutritionTab(panel, dish) {
  const nutrition = NUTRITION_BY_DISH[dish.id];
  if (!nutrition) {
    const unavailable = document.createElement("p");
    unavailable.className = "muted";
    unavailable.textContent = "Nutrition information is not available for this item.";
    panel.append(unavailable);
    return;
  }

  const note = document.createElement("p");
  note.className = "nutrition-note";
  note.textContent = "Approximate values per serving. Recipes and portion sizes vary; confirm ingredients with staff if you have dietary or allergy concerns.";
  panel.append(note);

  const list = document.createElement("dl");
  list.className = "nutrition-grid";
  [
    ["Calories", `${nutrition.calories} kcal`],
    ["Protein", `${nutrition.protein} g`],
    ["Carbohydrates", `${nutrition.carbs} g`],
    ["Fat", `${nutrition.fat} g`],
    ["Sodium", `${nutrition.sodium} mg`]
  ].forEach(([label, value]) => {
    const item = document.createElement("div");
    item.className = "nutrition-item";
    const term = document.createElement("dt");
    term.textContent = label;
    const amount = document.createElement("dd");
    amount.textContent = value;
    item.append(term, amount);
    list.append(item);
  });
  panel.append(list);
}

function renderReviewsTab(panel, dish) {
  const reviews = getDishReviews(dish.id);
  if (!reviews.length) {
    const empty = document.createElement("p");
    empty.className = "muted review-list";
    empty.textContent = "No reviews yet. Be the first to review this item.";
    panel.append(empty);
  } else {
    const list = document.createElement("div");
    list.className = "review-list";
    reviews.slice().reverse().forEach(review => {
      const entry = document.createElement("article");
      entry.className = "review-entry";
      const header = document.createElement("div");
      header.className = "review-entry-head";
      const score = document.createElement("span");
      score.className = "review-entry-rating";
      score.textContent = `${"★".repeat(Number(review.rating))} (${review.rating}/5)`;
      const date = document.createElement("time");
      date.className = "review-entry-date";
      if (review.date) {
        const parsedDate = new Date(review.date);
        if (!Number.isNaN(parsedDate.getTime())) {
          date.dateTime = parsedDate.toISOString();
          date.textContent = parsedDate.toLocaleDateString();
        }
      }
      header.append(score, date);
      const text = document.createElement("p");
      text.textContent = review.text;
      entry.append(header, text);
      list.append(entry);
    });
    panel.append(list);
  }

  const form = document.createElement("form");
  form.className = "review-form";
  const ratingLabel = document.createElement("label");
  ratingLabel.htmlFor = "review-rating";
  ratingLabel.textContent = "Your rating";
  const ratingSelect = document.createElement("select");
  ratingSelect.id = "review-rating";
  ratingSelect.name = "rating";
  ratingSelect.required = true;
  for (let score = 5; score >= 1; score--) {
    const option = document.createElement("option");
    option.value = String(score);
    option.textContent = `${score} out of 5`;
    ratingSelect.append(option);
  }

  const reviewLabel = document.createElement("label");
  reviewLabel.htmlFor = "review-text";
  reviewLabel.textContent = "Your review";
  const reviewInput = document.createElement("textarea");
  reviewInput.id = "review-text";
  reviewInput.name = "review";
  reviewInput.minLength = 3;
  reviewInput.maxLength = 500;
  reviewInput.required = true;
  reviewInput.placeholder = "Share what you liked about this item";

  const submit = document.createElement("button");
  submit.className = "btn";
  submit.type = "submit";
  submit.textContent = "Submit review";
  const status = document.createElement("p");
  status.className = "review-status";
  status.id = "review-status";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  status.textContent = "Reviews are saved in this browser only.";
  form.append(ratingLabel, ratingSelect, reviewLabel, reviewInput, submit, status);
  form.addEventListener("submit", event => {
    event.preventDefault();
    const text = reviewInput.value.trim();
    if (text.length < 3) {
      status.textContent = "Write at least 3 characters for your review.";
      reviewInput.focus();
      return;
    }

    try {
      const storedReviews = readJsonStorage(REVIEWS_KEY, {});
      if (!storedReviews || typeof storedReviews !== "object" || Array.isArray(storedReviews)) {
        throw new Error("Stored reviews are not in a valid format.");
      }
      const dishReviews = Array.isArray(storedReviews[dish.id]) ? storedReviews[dish.id] : [];
      dishReviews.push({
        rating: Number(ratingSelect.value),
        text,
        date: new Date().toISOString()
      });
      storedReviews[dish.id] = dishReviews;
      writeJsonStorage(REVIEWS_KEY, storedReviews);
      renderDetailTab("reviews", dish);
      updateDetailRating(dish);
      const updatedStatus = document.getElementById("review-status");
      if (updatedStatus) updatedStatus.textContent = "Your review was saved in this browser.";
    } catch (error) {
      console.error("Could not save this review:", error);
      status.textContent = "Could not save your review. Check browser storage and try again.";
    }
  });
  panel.append(form);
}

function renderDetailTab(tabName, dish) {
  // Update tab accessibility state and replace the panel with the selected content.
  const panel = document.getElementById("detail-tab-body");
  if (!panel) return;
  const tabs = [...document.querySelectorAll(".tab[data-detail-tab]")];
  tabs.forEach(tab => {
    const active = tab.dataset.detailTab === tabName;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
  });
  panel.setAttribute("aria-labelledby", `tab-${tabName}`);
  panel.replaceChildren();

  if (tabName === "reviews") {
    renderReviewsTab(panel, dish);
  } else if (tabName === "nutrition") {
    renderNutritionTab(panel, dish);
  } else {
    const description = document.createElement("p");
    description.textContent = `Our ${dish.name} is freshly prepared and served as part of our ${dish.category || "international"} menu.`;
    panel.append(description);
  }
}

function renderDishDetails() {
  const name = document.getElementById("detail-name");
  if (!name) return;

  // The URL ID selects the dish; saved selection supports cards opened without a query ID.
  const requestedId = new URLSearchParams(window.location.search).get("id");
  const selected = readJsonStorage(SELECTED_DISH_KEY, null);
  const savedFavorite = requestedId && getFavorites().find(item => item.id === requestedId);
  const dish = selected && (!requestedId || selected.id === requestedId)
    ? selected
    : savedFavorite || null;
  const content = document.getElementById("dish-detail-content");
  const notFound = document.getElementById("dish-not-found");
  if (!dish) {
    if (content) content.hidden = true;
    if (notFound) notFound.hidden = false;
    return;
  }

  document.title = `Yummy KH - ${dish.name}`;
  name.textContent = dish.name;
  const crumb = document.getElementById("detail-crumb");
  const detailImg = document.getElementById("detail-image");
  const detailDesc = document.getElementById("detail-description");
  if (crumb) crumb.textContent = dish.name;
  if (detailImg) {
    detailImg.src = dish.img;
    detailImg.alt = dish.name;
  }
  renderPrice(document.getElementById("detail-price"), dish);
  const discountNote = document.getElementById("detail-discount");
  const discountPercent = getDiscountPercent(dish);
  if (discountNote) {
    discountNote.hidden = !discountPercent;
    discountNote.textContent = discountPercent
      ? `Limited offer: ${discountPercent}% off. You save $${(dish.price - getUnitPrice(dish)).toFixed(2)} per item.`
      : "";
  }
  if (detailDesc) {
    detailDesc.textContent = `Enjoy ${dish.name}, freshly prepared from our ${dish.category || "international"} menu.`;
  }

  const detailTabs = [...document.querySelectorAll(".tab[data-detail-tab]")];
  detailTabs.forEach((tab, index) => {
    if (tab.dataset.detailBound === "true") return;
    tab.dataset.detailBound = "true";
    tab.addEventListener("click", () => {
      const currentDish = readJsonStorage(SELECTED_DISH_KEY, dish) || dish;
      renderDetailTab(tab.dataset.detailTab, currentDish);
    });
    tab.addEventListener("keydown", event => {
      let nextIndex = index;
      if (event.key === "ArrowRight") nextIndex = (index + 1) % detailTabs.length;
      else if (event.key === "ArrowLeft") nextIndex = (index + detailTabs.length - 1) % detailTabs.length;
      else if (event.key === "Home") nextIndex = 0;
      else if (event.key === "End") nextIndex = detailTabs.length - 1;
      else return;

      event.preventDefault();
      detailTabs[nextIndex].focus();
      detailTabs[nextIndex].click();
    });
  });
  renderDetailTab("description", dish);
  updateDetailRating(dish);

  const addButton = document.getElementById("add-to-cart");
  const favButton = document.getElementById("detail-favorite");
  [addButton, favButton].forEach(button => {
    if (!button) return;
    button.dataset.id = dish.id;
    button.dataset.name = dish.name;
    button.dataset.price = dish.price;
    button.dataset.img = dish.img;
  });
  if (content) content.hidden = false;
  if (notFound) notFound.hidden = true;
  updateFavoriteUI();
}

function initializePromoCarousel() {
  const carousel = document.getElementById("promo-carousel");
  if (!carousel) return;

  const slides = [...carousel.querySelectorAll(".promo-slide")];
  const dots = [...carousel.querySelectorAll(".promo-dot")];
  if (slides.length < 2 || dots.length !== slides.length) return;

  let activeIndex = 0;
  let timer;
  // Wrap slide indexes so previous/next navigation cycles continuously.
  function showSlide(index) {
    activeIndex = (index + slides.length) % slides.length;
    slides.forEach((slide, slideIndex) => {
      const active = slideIndex === activeIndex;
      slide.classList.toggle("active", active);
      slide.setAttribute("aria-hidden", String(!active));
      slide.tabIndex = active ? 0 : -1;
      dots[slideIndex].classList.toggle("active", active);
      dots[slideIndex].setAttribute("aria-pressed", String(active));
    });
  }

  function stopSlideshow() {
    window.clearInterval(timer);
  }

  function startSlideshow() {
    stopSlideshow();
    timer = window.setInterval(() => showSlide(activeIndex + 1), 5000);
  }

  carousel.querySelector(".promo-prev")?.addEventListener("click", () => {
    showSlide(activeIndex - 1);
    startSlideshow();
  });
  carousel.querySelector(".promo-next")?.addEventListener("click", () => {
    showSlide(activeIndex + 1);
    startSlideshow();
  });
  dots.forEach((dot, index) => {
    dot.addEventListener("click", () => {
      showSlide(index);
      startSlideshow();
    });
  });
  carousel.addEventListener("mouseenter", stopSlideshow);
  carousel.addEventListener("mouseleave", startSlideshow);
  carousel.addEventListener("focusin", stopSlideshow);
  carousel.addEventListener("focusout", event => {
    if (!carousel.contains(event.relatedTarget)) startSlideshow();
  });
  startSlideshow();
}

document.addEventListener("DOMContentLoaded", updateBadge);

document.addEventListener("DOMContentLoaded", () => {
  // Menu-page setup: add detail links, filtering, and initialize shared dish UI.
  document.querySelectorAll(".dish[data-category]").forEach(card => {
    const dish = getDishFromCard(card);
    if (!dish) return;

    const detailLink = document.createElement("a");
    detailLink.className = "dish-detail-link";
    detailLink.href = `Detailpape.html?id=${encodeURIComponent(dish.id)}`;
    detailLink.dataset.openDish = "";
    detailLink.textContent = "View details →";
    card.append(detailLink);
  });

  const categoryButtons = document.querySelectorAll(".cat");
  const dishes = document.querySelectorAll(".dish[data-category]");
  const searchInput = document.getElementById("dish-search");
  const noResults = document.getElementById("no-results");
  let activeCategory = "all";

  function filterDishes() {
    // A card must match both the selected category and the search text to remain visible.
    const query = searchInput ? searchInput.value.trim().toLowerCase() : "";
    let visibleCount = 0;

    dishes.forEach(dish => {
      const matchesCategory = activeCategory === "all" || dish.dataset.category === activeCategory;
      const matchesSearch = !query || (dish.dataset.name || "").toLowerCase().includes(query);
      const visible = matchesCategory && matchesSearch;
      dish.hidden = !visible;
      if (visible) visibleCount++;
    });

    if (noResults) noResults.hidden = visibleCount !== 0;
  }

  categoryButtons.forEach(button => {
    button.addEventListener("click", () => {
      categoryButtons.forEach(item => item.classList.remove("active"));
      button.classList.add("active");
      activeCategory = button.dataset.category;
      filterDishes();
    });
  });

  if (searchInput) searchInput.addEventListener("input", filterDishes);
  updateDishPriceDisplays();
  updateFavoriteUI();
  renderFavorites();
  renderDishDetails();
  initializePromoCarousel();
});

document.addEventListener("DOMContentLoaded", () => {
  // Responsive home navigation exposes its open state to CSS and assistive technology.
  const navbar = document.querySelector(".home-navbar");
  if (!navbar) return;

  const toggle = navbar.querySelector(".home-nav-toggle");
  const panel = navbar.querySelector(".home-nav-panel");
  if (!toggle || !panel) return;

  function closeMenu() {
    navbar.dataset.menuOpen = "false";
    toggle.setAttribute("aria-expanded", "false");
  }

  toggle.addEventListener("click", () => {
    const isOpen = navbar.dataset.menuOpen === "true";
    navbar.dataset.menuOpen = String(!isOpen);
    toggle.setAttribute("aria-expanded", String(!isOpen));
  });

  panel.querySelectorAll("a").forEach(link => {
    link.addEventListener("click", closeMenu);
  });

  document.addEventListener("click", event => {
    if (!navbar.contains(event.target)) closeMenu();
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && navbar.dataset.menuOpen === "true") {
      closeMenu();
      toggle.focus();
    }
  });

  window.addEventListener("resize", () => {
    if (window.innerWidth > 1100) closeMenu();
  });
});

const foodWheel = document.querySelector("#food-wheel");

if (foodWheel) {
  // The home-page wheel is a standalone rotating set of featured dishes.
  const dishes = [
    ["Beef Lok Lak", "../../../asset/khmerpic/khmerpic/beffloklak.jpg", "#f45e5e"],
    ["Kuy Teav", "../../../asset/khmerpic/khmerpic/kuytev.jpg", "#fc9a63"],
    ["Fish Amok", "../../../asset/khmerpic/khmerpic/ahmok.jpg", "#f56e2e"],
    ["Udon", "../../../asset/khmerpic/japenpic/Udon.jpg", "#94ac20"],
    ["Ramen", "../../../asset/khmerpic/japenpic/Ramen.jpg", "#93ae75"],
    ["Sushi", "../../../asset/khmerpic/japenpic/shusi.jpg", "#f7d297"],
  ];
  const hero = document.querySelector(".foodstop-hero");
  const mainImage = document.querySelector("#food-main-image");
  const dishName = document.querySelector("#food-dish-name");
  let activeIndex = 0;

  foodWheel.innerHTML = dishes.map((dish, index) =>
    '<button type="button" style="--i: ' + index + '" data-index="' + index + '" ' +
    'aria-label="Show ' + dish[0] + '" aria-pressed="false">' +
    '<img src="' + dish[1] + '" alt=""></button>'
  ).join("");

  let autoSpinTimer;
  function startAutoSpin() {
    window.clearInterval(autoSpinTimer);
    autoSpinTimer = window.setInterval(() => {
      selectDish(activeIndex + 1);
    }, 3500);
  }

  function selectDish(index) {
    // Keep the hero image, title, accent color, wheel position, and button states aligned.
    activeIndex = (index + dishes.length) % dishes.length;
    const [name, image, color] = dishes[activeIndex];
    if (mainImage) {
      mainImage.src = image;
      mainImage.alt = name;
    }
    if (dishName) dishName.textContent = name;
    if (hero) hero.style.setProperty("--dish-color", color);
    foodWheel.style.setProperty("--wheel-turn", String(-activeIndex * 60) + "deg");
    foodWheel.querySelectorAll("button").forEach((button, i) => {
      button.setAttribute("aria-pressed", String(i === activeIndex));
    });
  }

  foodWheel.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-index]");
    if (button) {
      selectDish(Number(button.dataset.index));
      startAutoSpin();
    }
  });

  document.querySelector("#food-prev")?.addEventListener("click", () => {
    selectDish(activeIndex - 1);
    startAutoSpin();
  });

  document.querySelector("#food-next")?.addEventListener("click", () => {
    selectDish(activeIndex + 1);
    startAutoSpin();
  });
  
  let scrollCooldown = false;
  // Convert deliberate vertical wheel gestures over the hero into dish changes.
  hero?.addEventListener("wheel", (event) => {
    if (Math.abs(event.deltaY) < 8 || scrollCooldown) return;
    event.preventDefault();
    scrollCooldown = true;
    selectDish(activeIndex + (event.deltaY > 0 ? 1 : -1));
    startAutoSpin();
    window.setTimeout(() => {
      scrollCooldown = false;
    }, 400);
  }, { passive: false });

  selectDish(activeIndex);
  startAutoSpin();
}