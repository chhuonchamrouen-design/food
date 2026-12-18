document.addEventListener("DOMContentLoaded", () => {
  // check on value in detail card
  const qtyEl = document.getElementById("qty-value");
  if (qtyEl) {
    let qty = 1;
    // decisment
    document.getElementById("qty-minus").onclick = () => {
      qty = Math.max(1, qty - 1); qtyEl.textContent = qty;
    };
    // increasement
    document.getElementById("qty-plus").onclick = () => {
      qty++; qtyEl.textContent = qty;
    };

    // add to card
    const addBtn = document.getElementById("add-to-cart");
    addBtn.onclick = () => {
      addToCart({
        id: addBtn.dataset.id,
        name: addBtn.dataset.name,
        price: parseFloat(addBtn.dataset.price),
        img: addBtn.dataset.img
      }, qty);
      addBtn.textContent = "Added ✓";
    };

    // add on buy now 
    document.getElementById("buy-now").onclick = () => {
      addToCart({
        id: addBtn.dataset.id,
        name: addBtn.dataset.name,
        price: parseFloat(addBtn.dataset.price),
        img: addBtn.dataset.img
      }, qty);

      // go to checkoutpage
      window.location.href = "Checkoutpage.html";
    };
    // Size buttons
    document.querySelectorAll(".size-btn").forEach(btn => {
      btn.onclick = () => {
        document.querySelectorAll(".size-btn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
      };
    });
  }



  // ---------- Cart page: render items ----------
  const cartList = document.getElementById("cart-items");
  if (cartList) {
    renderCart(cartList);
  }
  // ---------- Order summary (cart, checkout, payment) ----------
  renderSummary();
});


function renderCart(container) {
  const cart = getCart();
  const countEl = document.getElementById("cart-count");
  if (countEl) countEl.textContent = `Your Cart (${cart.length})`;
  if (cart.length === 0) {
    container.innerHTML = `<p class="muted">Your cart is empty.</p>`;
  } else {
    container.innerHTML = cart.map(item => `
      <div class="cart-row">
        <img src="${item.img}" alt="${item.name}">
        <div class="cart-name">
          <strong>${item.name}</strong>
          <span class="muted">${
            getDiscountPercent(item) ? `<span class="old-price">$${item.price.toFixed(2)}
            </span> <span class="sale-price">$${
            getUnitPrice(item).toFixed(2)}
            </span> · ${getDiscountPercent(item)}% off` : `$${item.price.toFixed(2)}`}
            </span>
        </div>
        <div class="qty-box">
          <button onclick="updateQty('${item.id}', -1); renderCart(document.getElementById('cart-items'))">−</button>
          <span>${item.qty}</span>
          <button onclick="updateQty('${item.id}', 1); renderCart(document.getElementById('cart-items'))">+</button>
        </div>
        <strong>$${(getUnitPrice(item) * item.qty).toFixed(2)}</strong>
        <button class="trash" onclick="removeFromCart('${item.id}'); renderCart(document.getElementById('cart-items'))">🗑</button>
      </div>
    `).join("");
  }
  renderSummary();
}


function renderSummary() {
  const { subtotal, discount, delivery, total } = getTotals();
  const set = (id, value) => {
  const el = document.getElementById(id);
  if (el) el.textContent = `$${value.toFixed(2)}`;
  };
  set("subtotal", subtotal);
  set("delivery", delivery);
  set("total", total);
  const discountRow = document.getElementById("discount-row");
  if (discountRow) discountRow.hidden = discount <= 0;
  const discountElement = document.getElementById("discount-total");
  if (discountElement) discountElement.textContent = `-$${discount.toFixed(2)}`;



  // Mini order list used on Checkout / Payment pages
  const mini = document.getElementById("summary-items");
  if (mini) {
    mini.innerHTML = getCart().map(i => `
      <div class="mini-item">
        <img src="${i.img}" alt="${i.name}">
        <div><strong>${i.name}</strong><br><span class="muted">${getDiscountPercent(i) ? `<span class="old-price">$${i.price.toFixed(2)}</span> <span class="sale-price">$${getUnitPrice(i).toFixed(2)}</span> × ${i.qty} · ${getDiscountPercent(i)}% off` : `$${i.price.toFixed(2)} × ${i.qty}`}</span></div>
      </div>
    `).join("") || `<p class="muted">No items yet.</p>`;
  }
}