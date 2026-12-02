const ServerLoader = ({ message = 'Connecting to server...' }) => {
  return (
    <div className="fixed inset-0 z-[9999] bg-white flex flex-col items-center justify-center">

      {/* Spinner */}
      <div className="w-16 h-16 border-4 border-gray-200 border-t-[#5f6FFF] rounded-full animate-spin" />

      {/* Title */}
      <h2 className="mt-7 text-xl font-semibold text-gray-800">
        Book Review
      </h2>

      {/* Status */}
      <p className="mt-2 text-sm text-gray-500">
        {message}
      </p>

      {/* Animated dots */}
      <div className="flex gap-1 mt-5">
        <span className="w-2 h-2 bg-[#5f6FFF] rounded-full animate-bounce" />
        <span className="w-2 h-2 bg-[#5f6FFF] rounded-full animate-bounce [animation-delay:150ms]" />
        <span className="w-2 h-2 bg-[#5f6FFF] rounded-full animate-bounce [animation-delay:300ms]" />
      </div>

    </div>
  );
};

export default ServerLoader;