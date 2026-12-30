use super::*;

#[tauri::command]
pub(crate) async fn list_movies(
    library_id: Option<i64>,
    search: Option<String>,
) -> Result<Vec<store::MovieSummary>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = store::open_app()?;
        let mut rows = store::list_movies(&conn, library_id, search.as_deref())?;
        for m in &mut rows {
            m.cover_portrait = artwork::for_view(m.cover_portrait.take());
            m.cover_landscape = artwork::for_view(m.cover_landscape.take());
        }
        Ok(rows)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) fn get_movie_files(
    movie_id: i64,
    library_id: i64,
) -> Result<Vec<store::MovieFile>, String> {
    let conn = store::open_app()?;
    store::get_movie_files(&conn, movie_id, library_id)
}

#[tauri::command]
pub(crate) fn get_movie(movie_id: i64) -> Result<store::MovieDetail, String> {
    let conn = store::open_app()?;
    let mut movie = store::get_movie(&conn, movie_id)?;
    movie.cover_portrait = artwork::for_view(movie.cover_portrait);
    movie.cover_landscape = artwork::for_view(movie.cover_landscape);
    Ok(movie)
}

#[tauri::command]
pub(crate) fn open_movie(
    app: tauri::AppHandle,
    movie_id: i64,
    library_id: i64,
) -> Result<String, String> {
    player::open_movie(&app, movie_id, library_id)
}

/// Open one library-scoped file. The frontend sends an id, never a path.
#[tauri::command]
pub(crate) fn open_movie_file(
    app: tauri::AppHandle,
    file_id: i64,
    library_id: i64,
) -> Result<String, String> {
    player::open_movie_file(&app, file_id, library_id)
}

/// Reveal the movie's primary file in the system file browser.
#[tauri::command]
pub(crate) fn open_movie_location(
    app: tauri::AppHandle,
    movie_id: i64,
    library_id: i64,
) -> Result<String, String> {
    let conn = store::open_app()?;
    let files = store::get_movie_files(&conn, movie_id, library_id)?;
    let file = files
        .iter()
        .find(|file| file.is_primary)
        .or_else(|| files.first())
        .ok_or_else(|| "该影片没有已入库的文件".to_string())?;
    if !Path::new(&file.path).exists() {
        return Err(format!("文件不存在：{}", file.path));
    }
    // The stored files.path comes from the database, so it is untrusted: a
    // row edited from outside the app must still point at a video container.
    if !scanner::is_video_path(Path::new(&file.path)) {
        return Err(format!("不是受支持的视频文件：{}", file.path));
    }

    app.opener()
        .reveal_item_in_dir(&file.path)
        .map_err(|error| format!("无法打开文件位置：{error}"))?;
    logger::info(&format!(
        "movie location opened id={movie_id} library={library_id}"
    ));
    Ok(file.path.clone())
}

/// Remove file records from this library. Shared metadata and covers remain
/// until the last reference is removed. Video files are never touched.
#[tauri::command]
pub(crate) async fn delete_movies(movie_ids: Vec<i64>, library_id: i64) -> Result<usize, String> {
    tauri::async_runtime::spawn_blocking(move || delete_movies_blocking(&movie_ids, library_id))
        .await
        .map_err(|error| format!("删除影片任务异常结束：{error}"))?
}

fn delete_movies_blocking(movie_ids: &[i64], library_id: i64) -> Result<usize, String> {
    let conn = store::open_app()?;
    let removed = store::delete_selection(&conn, library_id, movie_ids).inspect_err(|error| {
        logger::error(&format!(
            "delete selection failed library={library_id}: {error}"
        ));
    })?;
    for (movie_id, movie) in &removed {
        let covers_removed: usize = movie
            .cover_paths
            .iter()
            .map(|cover| remove_cover_files(&conn, cover))
            .sum();
        logger::info(&format!(
            "movie removed from library id={movie_id} code={} library={library_id} \
             files={} movie_deleted={} covers_removed={covers_removed}",
            movie.code, movie.files_deleted, movie.movie_deleted
        ));
    }
    Ok(removed.len())
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub(crate) async fn update_movie_meta(
    movie_id: i64,
    title: Option<String>,
    code: Option<String>,
    description: Option<String>,
    category: Option<String>,
    series: Option<String>,
    studio: Option<String>,
    release_date: Option<String>,
    duration: Option<i64>,
    director: Option<String>,
    maker: Option<String>,
    actors: Option<String>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        update_movie_meta_blocking(
            movie_id,
            title,
            code,
            description,
            category,
            series,
            studio,
            release_date,
            duration,
            director,
            maker,
            actors,
        )
    })
    .await
    .map_err(|error| format!("保存影片信息任务异常结束：{error}"))?
}

#[allow(clippy::too_many_arguments)]
fn update_movie_meta_blocking(
    movie_id: i64,
    title: Option<String>,
    code: Option<String>,
    description: Option<String>,
    category: Option<String>,
    series: Option<String>,
    studio: Option<String>,
    release_date: Option<String>,
    duration: Option<i64>,
    director: Option<String>,
    maker: Option<String>,
    actors: Option<String>,
) -> Result<(), String> {
    let conn = store::open_app()?;
    let result = store::update_movie_meta(
        &conn,
        movie_id,
        title.as_deref(),
        code.as_deref(),
        description.as_deref(),
        category.as_deref(),
        series.as_deref(),
        studio.as_deref(),
        release_date.as_deref(),
        duration,
        director.as_deref(),
        maker.as_deref(),
        actors.as_deref(),
    );
    match &result {
        Ok(()) => logger::info(&format!("movie meta updated id={movie_id}")),
        Err(error) => logger::error(&format!("movie meta update failed id={movie_id}: {error}")),
    }
    result
}
