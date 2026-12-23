#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod system_fonts;
mod canvas_directory;

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            system_fonts::list_system_fonts,
            canvas_directory::list_directory_canvases,
            canvas_directory::read_directory_canvas,
            canvas_directory::write_directory_canvas,
            canvas_directory::read_directory_drafts,
            canvas_directory::write_directory_draft,
            canvas_directory::remove_directory_draft,
            canvas_directory::copy_directory_recovery,
            canvas_directory::read_directory_previous,
        ])
        .run(tauri::generate_context!())
        .expect("Could not start Excalidraw Desktop");
}
