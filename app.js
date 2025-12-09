/**
 * Aplicación Principal - Sistema de Tienda de Ropa
 * Maneja la interfaz de usuario y las interacciones del inventario
 */

if (!window.TiendaApp) {
    class TiendaApp {
    constructor() {
        this.currentEditId = null;
        this.currentDeleteId = null;
        this.searchTimeout = null;
        this.productos = [];
        this.filteredProductos = [];
        
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => this.init());
        } else {
            this.init();
        }
    }

    async init() {
        console.log(' Inicializando aplicación de tienda...');
        
        // Verificar conexión disponible
        if (!window.supabaseConnection || !window.supabaseConnection.isInitialized) {
            console.error(' Conexión con Supabase no disponible');
            this.renderTable();
            return;
        }

        this.setupEventListeners();
        
        // Intentar cargar productos, pero no fallar si hay error
        try {
            await this.loadProductos();
        } catch (err) {
            console.error(' Error inicial al cargar productos:', err);
            this.renderTable(); // Mostrar tabla vacía al menos
        }
        
        console.log(' Aplicación inicializada correctamente');
    }

    setupEventListeners() {
        const productForm = document.getElementById('productForm');
        if (productForm) {
            productForm.addEventListener('submit', (e) => this.handleFormSubmit(e));
        }

        // Botón para generar SKU automático
        const generateSKUBtn = document.getElementById('generateSKU');
        if (generateSKUBtn) {
            generateSKUBtn.addEventListener('click', () => {
                const nombreInput = document.getElementById('nombre');
                if (nombreInput && nombreInput.value.trim()) {
                    const nuevoSKU = this.generateAutoSKU(nombreInput.value);
                    document.getElementById('sku').value = nuevoSKU;
                } else {
                    this.showNotification(' Por favor, ingresa un nombre de producto primero', 'warning');
                }
            });
        }

        const editForm = document.getElementById('editProductForm');
        if (editForm) {
            editForm.addEventListener('submit', (e) => this.handleEditSubmit(e));
        }

        const searchInput = document.getElementById('searchInput');
        if (searchInput) {
            searchInput.addEventListener('input', (e) => this.handleSearch(e));
        }

        const refreshBtn = document.getElementById('refreshTable');
        if (refreshBtn) {
            refreshBtn.addEventListener('click', () => this.loadProductos());
        }

        const closeButtons = document.querySelectorAll('.close');
        closeButtons.forEach(btn => {
            btn.addEventListener('click', (e) => this.closeModal(e.target.closest('.modal')));
        });

        const cancelEditBtn = document.getElementById('cancelEdit');
        const saveEditBtn = document.getElementById('saveEdit');
        if (cancelEditBtn) {
            cancelEditBtn.addEventListener('click', () => this.closeEditModal());
        }
        if (saveEditBtn) {
            saveEditBtn.addEventListener('click', () => this.handleEditSubmit());
        }

        const confirmDeleteBtn = document.getElementById('confirmDelete');
        const cancelDeleteBtn = document.getElementById('cancelDelete');
        
        if (confirmDeleteBtn) {
            confirmDeleteBtn.addEventListener('click', () => this.confirmDelete());
        }
        
        if (cancelDeleteBtn) {
            cancelDeleteBtn.addEventListener('click', () => this.closeDeleteModal());
        }

        window.addEventListener('click', (e) => {
            if (e.target.classList.contains('modal')) {
                this.closeModal(e.target);
            }
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.closeAllModals();
            }
        });
    }

    generateAutoSKU(nombre) {
        // Generar SKU único: primeras 3 letras + timestamp completo + número aleatorio de 5 dígitos
        const prefix = nombre.substring(0, 3).toUpperCase().replace(/[^A-Z]/g, '') || 'SKU';
        const timestamp = Date.now().toString(); // Timestamp completo (13 dígitos)
        const random = Math.floor(Math.random() * 100000).toString().padStart(5, '0');
        return `${prefix}-${timestamp}-${random}`;
    }

    async handleFormSubmit(e) {
        e.preventDefault();
        
        const submitBtn = e.target.querySelector('button[type="submit"]');
        const originalText = submitBtn.innerHTML;
        
        // Prevenir doble clic
        if (submitBtn.disabled) return;
        
        try {
            submitBtn.innerHTML = '<span class="loading"></span>Guardando...';
            submitBtn.disabled = true;

            const formData = new FormData(e.target);
            const productoData = Object.fromEntries(formData.entries());

            // Siempre generar un SKU nuevo y único
            productoData.sku = this.generateAutoSKU(productoData.nombre);
            
            console.log('Creando producto con SKU:', productoData.sku);

            const result = await window.supabaseConnection.createProducto(productoData);

            if (result.success) {
                this.showNotification(' Producto agregado exitosamente', 'success');
                e.target.reset();
                document.getElementById('sku').value = ''; // Limpiar SKU para próximo uso
                await this.loadProductos();
            } else {
                this.showNotification(result.message, 'error');
            }

        } catch (error) {
            console.error('Error en formulario:', error);
            this.showNotification(' Error inesperado: ' + error.message, 'error');
        } finally {
            submitBtn.innerHTML = originalText;
            submitBtn.disabled = false;
        }
    }

    async handleEditSubmit(e) {
        if (e) e.preventDefault();
        
        console.warn('=== INICIANDO handleEditSubmit ===');
        
        // Leer el ID del atributo del botón
        const saveBtn = document.getElementById('saveEdit');
        console.warn('Botón obtenido:', saveBtn);
        
        const dataEditId = saveBtn.getAttribute('data-edit-id');
        console.warn('data-edit-id del botón:', dataEditId);
        
        const currentEditId = parseInt(dataEditId);
        console.warn('currentEditId parseado:', currentEditId);
        
        if (!currentEditId || isNaN(currentEditId) || currentEditId <= 0) {
            console.error('ID inválido:', currentEditId);
            this.showNotification('✗ Error: ID de producto no válido', 'error');
            return;
        }

        const originalText = saveBtn.innerHTML;
        console.warn('Texto original del botón:', originalText);
        
        try {
            saveBtn.innerHTML = '<span class="loading"></span>Guardando...';
            saveBtn.disabled = true;
            console.warn('Estado de cargando mostrado');

            const form = document.getElementById('editProductForm');
            console.warn('Formulario obtenido:', form);
            
            const formData = new FormData(form);
            let productoData = Object.fromEntries(formData.entries());
            console.warn('Datos del formulario:', productoData);

            const camposEditables = ['nombre', 'categoria', 'talla', 'color', 'material', 'precio', 'stock', 'descripcion'];
            productoData = Object.fromEntries(
                Object.entries(productoData).filter(([key]) => camposEditables.includes(key))
            );
            console.warn('Datos filtrados:', productoData);
            
            console.warn('Llamando a updateProducto...');
            const result = await window.supabaseConnection.updateProducto(currentEditId, productoData);
            console.warn('Resultado de updateProducto:', result);

            if (result && result.success) {
                console.warn('SUCCESS - Actualización exitosa');
                this.showNotification('✓ Producto actualizado exitosamente', 'success');
                saveBtn.removeAttribute('data-edit-id');
                this.closeEditModal();
                await this.loadProductos();
            } else {
                console.error('FAIL - Actualización falló:', result);
                const errorMsg = result && result.message ? result.message : 'Error desconocido';
                this.showNotification('✗ ' + errorMsg, 'error');
            }

        } catch (error) {
            console.error('EXCEPTION:', error);
            this.showNotification('✗ Error: ' + error.message, 'error');
        } finally {
            console.warn('Restaurando botón');
            saveBtn.innerHTML = originalText;
            saveBtn.disabled = false;
            console.warn('=== FIN handleEditSubmit ===');
        }
    }

    handleSearch(e) {
        const searchTerm = e.target.value.trim().toLowerCase();
        
        clearTimeout(this.searchTimeout);
        this.searchTimeout = setTimeout(() => {
            this.filterProductos(searchTerm);
        }, 300);
    }

    filterProductos(searchTerm) {
        if (!searchTerm) {
            this.filteredProductos = [...this.productos];
        } else {
            this.filteredProductos = this.productos.filter(producto => {
                const searchText = (producto.nombre + ' ' + producto.categoria + ' ' + producto.color + ' ' + producto.sku).toLowerCase();
                return searchText.includes(searchTerm);
            });
        }
        
        this.renderTable();
    }

    async loadProductos() {
        const refreshBtn = document.getElementById('refreshTable');
        let originalText = '';
        
        try {
            // Verificar que la conexión está disponible
            if (!window.supabaseConnection || !window.supabaseConnection.isInitialized) {
                console.warn(' Conexión no inicializada');
                this.productos = [];
                this.filteredProductos = [];
                this.renderTable();
                return;
            }

            originalText = refreshBtn ? refreshBtn.innerHTML : 'Actualizar';
            
            if (refreshBtn) {
                refreshBtn.innerHTML = '<span class="loading"></span>Cargando...';
                refreshBtn.disabled = true;
            }

            // Timeout máximo de 10 segundos
            const timeoutPromise = new Promise((_, reject) => 
                setTimeout(() => reject(new Error('Timeout al cargar productos')), 10000)
            );

            const result = await Promise.race([
                window.supabaseConnection.getAllProductos(),
                timeoutPromise
            ]);

            if (result.success) {
                this.productos = result.data || [];
                this.filteredProductos = [...this.productos];
                this.renderTable();
                
                if (result.count !== undefined) {
                    this.showNotification(' ' + result.count + ' productos cargados', 'info');
                }
            } else {
                console.warn('Error cargando productos:', result.message);
                this.showNotification(result.message, 'error');
                this.productos = [];
                this.filteredProductos = [];
                this.renderTable();
            }

        } catch (error) {
            console.error('Error al cargar productos:', error);
            this.showNotification(' Verifica que la tabla "productos" existe en Supabase', 'error');
            this.productos = [];
            this.filteredProductos = [];
            this.renderTable();
        } finally {
            if (refreshBtn) {
                refreshBtn.innerHTML = originalText;
                refreshBtn.disabled = false;
            }
        }
    }

    renderTable() {
        const tableBody = document.getElementById('productosTableBody');
        if (!tableBody) return;

        tableBody.innerHTML = '';

        if (this.filteredProductos.length === 0) {
            tableBody.innerHTML = '<tr><td colspan="10" style="text-align: center; padding: 40px; color: #666;"><strong>No se encontraron productos en el inventario</strong></td></tr>';
            return;
        }

        this.filteredProductos.forEach(producto => {
            const row = this.createTableRow(producto);
            tableBody.appendChild(row);
        });
    }

    createTableRow(producto) {
        const row = document.createElement('tr');
        
        // DEBUG: Imprimir el ID para verificar qué se está recibiendo
        console.log('Creando fila para producto:', { id: producto.id, nombre: producto.nombre, tipo: typeof producto.id });
        
        let stockClass = 'stock-ok';
        if (producto.stock === 0) {
            stockClass = 'stock-agotado';
        } else if (producto.stock < 10) {
            stockClass = 'stock-bajo';
        }

        const deleteBtn = document.createElement('button');
        deleteBtn.className = 'btn btn-delete';
        deleteBtn.title = 'Eliminar';
        deleteBtn.setAttribute('data-product-id', String(producto.id));
        deleteBtn.setAttribute('data-product-name', producto.nombre);

        const editBtn = document.createElement('button');
        editBtn.className = 'btn btn-edit';
        editBtn.title = 'Editar';
        editBtn.setAttribute('data-product-id', String(producto.id));

        // Event listeners para los botones
        deleteBtn.addEventListener('click', (e) => {
            e.preventDefault();
            const id = parseInt(deleteBtn.getAttribute('data-product-id'));
            const name = deleteBtn.getAttribute('data-product-name');
            console.log('Botón eliminar clickeado. ID:', id, 'Nombre:', name, 'Tipo ID:', typeof id);
            this.deleteProducto(id, name);
        });

        editBtn.addEventListener('click', (e) => {
            e.preventDefault();
            const id = parseInt(editBtn.getAttribute('data-product-id'));
            console.log('Botón editar clickeado. ID:', id, 'Tipo ID:', typeof id);
            this.editProducto(id);
        });

        const actionsTd = document.createElement('td');
        actionsTd.appendChild(editBtn);
        actionsTd.appendChild(deleteBtn);

        row.innerHTML = '<td>' + producto.id + '</td><td>' + this.escapeHtml(producto.nombre) + '</td><td>' + this.escapeHtml(producto.categoria) + '</td><td>' + this.escapeHtml(producto.talla) + '</td><td>' + this.escapeHtml(producto.color) + '</td><td>' + this.escapeHtml(producto.material) + '</td><td>$' + parseFloat(producto.precio).toFixed(2) + '</td><td class="' + stockClass + '">' + producto.stock + '</td><td>' + this.escapeHtml(producto.sku) + '</td>';
        
        row.appendChild(actionsTd);

        return row;
    }

    async editProducto(id) {
        console.log('editProducto: ID=', id, 'Tipo=', typeof id);
        
        // Validar que el ID sea válido
        if (!id || isNaN(id) || id <= 0) {
            console.error('editProducto: ID inválido:', id);
            this.showNotification('Error: ID de producto no válido', 'error');
            return;
        }

        try {
            const numId = parseInt(id);
            console.log('editProducto: Cargando producto con ID:', numId);
            
            const result = await window.supabaseConnection.getProductoById(numId);

            if (result.success && result.data) {
                // Guardar el ID en el botón de guardar en lugar de en una variable
                const saveBtn = document.getElementById('saveEdit');
                saveBtn.setAttribute('data-edit-id', String(numId));
                
                console.log('editProducto: Producto cargado exitosamente. ID guardado en botón:', numId);
                this.fillEditForm(result.data);
                this.openEditModal();
            } else {
                console.error('editProducto: Error al cargar - ', result.message);
                this.showNotification('Error al cargar datos del producto', 'error');
            }

        } catch (error) {
            console.error('editProducto: Error inesperado:', error);
            this.showNotification('Error inesperado: ' + error.message, 'error');
        }
    }

    fillEditForm(producto) {
        document.getElementById('editNombre').value = producto.nombre;
        document.getElementById('editCategoria').value = producto.categoria;
        document.getElementById('editTalla').value = producto.talla;
        document.getElementById('editColor').value = producto.color;
        document.getElementById('editMaterial').value = producto.material;
        document.getElementById('editSku').value = producto.sku;
        document.getElementById('editPrecio').value = producto.precio;
        document.getElementById('editStock').value = producto.stock;
        document.getElementById('editDescripcion').value = producto.descripcion || '';
    }

    deleteProducto(id, name) {
        // Validar que el ID sea un número válido
        if (!id || isNaN(id) || id <= 0) {
            console.error('ID inválido:', id);
            this.showNotification('Error: ID de producto no válido', 'error');
            return;
        }
        
        if (!name || name.trim() === '') {
            console.error('Nombre inválido:', name);
            this.showNotification('Error: Nombre de producto no válido', 'error');
            return;
        }
        
        console.log('deleteProducto: Preparando eliminar producto ID:', id, 'Nombre:', name);
        
        // Guardar el ID en el botón de confirmación como atributo data
        const confirmBtn = document.getElementById('confirmDelete');
        confirmBtn.setAttribute('data-delete-id', String(parseInt(id)));
        
        document.getElementById('deleteProductName').textContent = name;
        this.openDeleteModal();
    }

    async confirmDelete() {
        // Leer el ID del atributo del botón
        const confirmBtn = document.getElementById('confirmDelete');
        const currentId = parseInt(confirmBtn.getAttribute('data-delete-id'));
        
        console.log('confirmDelete: currentId=', currentId);
        
        if (!currentId || isNaN(currentId) || currentId <= 0) {
            console.error('confirmDelete: ID inválido:', currentId);
            this.showNotification('Error: ID de producto no válido', 'error');
            return;
        }

        const originalText = confirmBtn.innerHTML;

        try {
            confirmBtn.innerHTML = '<span class="loading"></span>Eliminando...';
            confirmBtn.disabled = true;

            console.log('confirmDelete: Enviando solicitud de eliminación para ID:', currentId);
            const result = await window.supabaseConnection.deleteProducto(currentId);

            if (result.success) {
                console.log('confirmDelete: Eliminación exitosa');
                this.showNotification('✓ Producto eliminado correctamente', 'success');
                confirmBtn.removeAttribute('data-delete-id'); // Limpiar el atributo
                this.closeDeleteModal();
                await this.loadProductos();
            } else {
                console.error('confirmDelete: Error en eliminación:', result.message);
                this.showNotification(result.message, 'error');
            }

        } catch (error) {
            console.error('confirmDelete: Error inesperado:', error);
            this.showNotification('✗ Error inesperado: ' + error.message, 'error');
        } finally {
            confirmBtn.innerHTML = originalText;
            confirmBtn.disabled = false;
        }
    }

    openEditModal() {
        const modal = document.getElementById('editModal');
        if (modal) {
            modal.style.display = 'block';
            document.body.style.overflow = 'hidden';
        }
    }

    closeEditModal() {
        const modal = document.getElementById('editModal');
        if (modal) {
            modal.style.display = 'none';
            document.body.style.overflow = 'auto';
            // NO limpiar currentEditId aquí - será limpiado cuando se guarde exitosamente
            document.getElementById('editProductForm').reset();
        }
    }

    openDeleteModal() {
        const modal = document.getElementById('deleteModal');
        if (modal) {
            modal.style.display = 'block';
            document.body.style.overflow = 'hidden';
        }
    }

    closeDeleteModal() {
        const modal = document.getElementById('deleteModal');
        if (modal) {
            modal.style.display = 'none';
            document.body.style.overflow = 'auto';
        }
        console.log('closeDeleteModal: Modal cerrado');
    }

    closeModal(modal) {
        if (modal) {
            modal.style.display = 'none';
            document.body.style.overflow = 'auto';
        }
    }

    closeAllModals() {
        const modals = document.querySelectorAll('.modal');
        modals.forEach(modal => {
            modal.style.display = 'none';
        });
        document.body.style.overflow = 'auto';
        
        // Limpiar los atributos de los botones
        const saveEditBtn = document.getElementById('saveEdit');
        if (saveEditBtn) {
            saveEditBtn.removeAttribute('data-edit-id');
        }
        
        const confirmDeleteBtn = document.getElementById('confirmDelete');
        if (confirmDeleteBtn) {
            confirmDeleteBtn.removeAttribute('data-delete-id');
        }
    }

    showNotification(message, type) {
        if (!type) type = 'info';
        const container = document.getElementById('notificationContainer');
        if (!container) return;

        const notification = document.createElement('div');
        notification.className = 'notification ' + type;
        notification.textContent = message;
        
        container.appendChild(notification);

        setTimeout(() => {
            notification.style.opacity = '1';
        }, 10);

        setTimeout(() => {
            notification.style.opacity = '0';
            setTimeout(() => {
                notification.remove();
            }, 300);
        }, (window.APP_CONFIG && window.APP_CONFIG.notifications && window.APP_CONFIG.notifications.duration) || 4000);
    }

    escapeHtml(unsafe) {
        if (typeof unsafe !== 'string') return '';
        return unsafe.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
    }
}

window.showNotification = function(message, type) {
    if (window.app && typeof window.app.showNotification === 'function') {
        window.app.showNotification(message, type);
    }
};

    window.app = new TiendaApp();
}
